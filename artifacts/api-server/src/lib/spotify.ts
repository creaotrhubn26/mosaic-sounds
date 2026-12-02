import { pool } from "@workspace/db";
import { logger } from "./logger";
import { createOAuthState, decryptSecret, encryptSecret, parseOAuthState, SecureTokenError } from "./secure-tokens";
import type { MusicTrack } from "./music-search";

// Spotify integration:
// - Catalogue search with the app's own token (Client Credentials) — no user sign-in needed.
// - "Export set as Spotify playlist": Authorization Code flow tied to the signed-in Mosaic Beats
//   account (Clerk). The refresh token is stored encrypted in mosaic_beats.spotify_connections.
// Env: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET; optional SPOTIFY_REDIRECT_URI.
//
// Endpoint paths follow the long-standing Web API. Where Spotify has renamed playlist endpoints,
// the code tries the newer path as a fallback (see createPlaylistOnSpotify / addTracks).

const ACCOUNTS = "https://accounts.spotify.com";
const API = "https://api.spotify.com/v1";
const SCOPES = ["playlist-modify-private", "playlist-modify-public", "user-read-private"];
const OAUTH_FLOW = "spotify";
// Netlify functions stop after 60 s; 100 songs matched 6 at a time stays well inside that.
const MAX_PLAYLIST_TRACKS = 100;
const MATCH_CONCURRENCY = 6;

export class SpotifyError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
  }
}

function credentials(): { clientId: string; clientSecret: string } {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) throw new SpotifyError("Spotify is not configured", 503);
  return { clientId, clientSecret };
}

export function isSpotifyConfigured(): boolean {
  return Boolean(process.env.SPOTIFY_CLIENT_ID?.trim() && process.env.SPOTIFY_CLIENT_SECRET?.trim());
}

async function tokenRequest(body: Record<string, string>): Promise<{
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}> {
  const { clientId, clientSecret } = credentials();
  const response = await fetch(`${ACCOUNTS}/api/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || typeof data.access_token !== "string") {
    throw new SpotifyError(`Spotify token request failed (${response.status})`, response.status === 400 ? 401 : 502);
  }
  return data as { access_token: string; expires_in: number; refresh_token?: string; scope?: string };
}

async function spotifyFetch(path: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  return fetch(path.startsWith("http") ? path : `${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(10_000),
  });
}

// ─── Catalogue search (app token) ─────────────────────────────────────────────

let appToken: { value: string; expiresAt: number } | null = null;

async function getAppToken(): Promise<string> {
  if (appToken && appToken.expiresAt > Date.now() + 30_000) return appToken.value;
  const token = await tokenRequest({ grant_type: "client_credentials" });
  appToken = { value: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 };
  return token.access_token;
}

type SpotifyTrackObject = {
  id: string;
  name: string;
  artists?: Array<{ name: string }>;
  album?: { name?: string; images?: Array<{ url: string; width?: number }> };
  preview_url?: string | null;
  external_urls?: { spotify?: string };
  duration_ms?: number;
  uri: string;
};

function toMusicTrack(track: SpotifyTrackObject): MusicTrack {
  const images = track.album?.images ?? [];
  return {
    provider: "spotify",
    id: track.id,
    title: track.name,
    artist: (track.artists ?? []).map((a) => a.name).join(", "),
    album: track.album?.name ?? null,
    artworkUrl: images[0]?.url ?? null,
    previewUrl: track.preview_url ?? null,
    url: track.external_urls?.spotify ?? `https://open.spotify.com/track/${track.id}`,
    durationMs: track.duration_ms ?? null,
  };
}

async function searchTracks(query: string, accessToken: string, limit: number): Promise<SpotifyTrackObject[]> {
  const params = new URLSearchParams({ q: query, type: "track", limit: String(limit) });
  const response = await spotifyFetch(`/search?${params}`, accessToken);
  if (!response.ok) throw new SpotifyError(`Spotify search failed (${response.status})`, 502);
  const data = (await response.json()) as { tracks?: { items?: SpotifyTrackObject[] } };
  return (data.tracks?.items ?? []).filter((t) => t && typeof t.id === "string");
}

export async function searchSpotifyCatalog(query: string, limit = 10): Promise<MusicTrack[]> {
  return (await searchTracks(query, await getAppToken(), limit)).map(toMusicTrack);
}

// ─── Account connection (authorization code flow) ────────────────────────────

export function spotifyCallbackUri(requestOrigin: string): string {
  const configured = process.env.SPOTIFY_REDIRECT_URI?.trim();
  if (configured) return configured;
  const host = process.env.SPOTIFY_CALLBACK_HOST?.trim().replace(/\/$/, "");
  return `${host || requestOrigin}/api/spotify/callback`;
}

export function buildSpotifyConnectUrl(accountId: string, appRedirectUri: string, callbackUri: string): string {
  const { clientId } = credentials();
  const url = new URL(`${ACCOUNTS}/authorize`);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", callbackUri);
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("state", createOAuthState({ flow: OAUTH_FLOW, accountId, redirectUri: appRedirectUri }));
  return url.toString();
}

export function appRedirectFromState(rawState: string | undefined): string | null {
  if (!rawState) return null;
  try {
    return parseOAuthState(rawState, OAUTH_FLOW).redirectUri;
  } catch {
    return null;
  }
}

export async function completeSpotifyConnect(code: string, rawState: string, callbackUri: string): Promise<{ displayName: string | null }> {
  let state;
  try {
    state = parseOAuthState(rawState, OAUTH_FLOW);
  } catch (error) {
    throw new SpotifyError(error instanceof SecureTokenError ? error.message : "Invalid OAuth state");
  }

  const token = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: callbackUri });
  if (!token.refresh_token) throw new SpotifyError("Spotify did not return a refresh token", 502);

  const meResponse = await spotifyFetch("/me", token.access_token);
  if (!meResponse.ok) throw new SpotifyError(`Could not read the Spotify profile (${meResponse.status})`, 502);
  const me = (await meResponse.json()) as { id?: string; display_name?: string | null };
  if (!me.id) throw new SpotifyError("Spotify profile has no id", 502);

  await pool.query(
    `insert into mosaic_beats.spotify_connections (account_id, encrypted_refresh_token, spotify_user_id, display_name, granted_scopes)
       values ($1, $2, $3, $4, $5)
     on conflict (account_id) do update set
       encrypted_refresh_token = excluded.encrypted_refresh_token,
       spotify_user_id = excluded.spotify_user_id,
       display_name = excluded.display_name,
       granted_scopes = excluded.granted_scopes,
       updated_at = now()`,
    [state.accountId, encryptSecret(token.refresh_token), me.id, me.display_name ?? null, token.scope ?? null],
  );
  return { displayName: me.display_name ?? null };
}

type ConnectionRow = { encrypted_refresh_token: string; spotify_user_id: string; display_name: string | null };

async function getConnection(accountId: string): Promise<ConnectionRow | null> {
  const result = await pool.query<ConnectionRow>(
    "select encrypted_refresh_token, spotify_user_id, display_name from mosaic_beats.spotify_connections where account_id = $1",
    [accountId],
  );
  return result.rows[0] ?? null;
}

export async function getSpotifyStatus(accountId: string): Promise<{ connected: boolean; displayName: string | null }> {
  const connection = await getConnection(accountId);
  return { connected: Boolean(connection), displayName: connection?.display_name ?? null };
}

export async function disconnectSpotify(accountId: string): Promise<void> {
  await pool.query("delete from mosaic_beats.spotify_connections where account_id = $1", [accountId]);
}

async function userAccessToken(accountId: string, connection: ConnectionRow): Promise<string> {
  const token = await tokenRequest({
    grant_type: "refresh_token",
    refresh_token: decryptSecret(connection.encrypted_refresh_token),
  });
  // Spotify may rotate the refresh token; keep the newest one.
  if (token.refresh_token) {
    await pool.query(
      "update mosaic_beats.spotify_connections set encrypted_refresh_token = $2, updated_at = now() where account_id = $1",
      [accountId, encryptSecret(token.refresh_token)],
    );
  }
  return token.access_token;
}

// ─── Playlist export ──────────────────────────────────────────────────────────

export type PlaylistTrackInput = { title: string; artist: string; spotifyId?: string | null };

function normalize(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\([^)]*\)|\[[^\]]*\]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

// Finds the best Spotify match for a song from the app's catalogue.
async function matchTrack(track: PlaylistTrackInput, accessToken: string): Promise<string | null> {
  if (track.spotifyId) return `spotify:track:${track.spotifyId}`;
  const title = track.title.replace(/["']/g, "");
  const artist = track.artist.split(/,|&| feat\.? | ft\.? /i)[0]?.replace(/["']/g, "").trim() ?? "";
  for (const query of [`track:${title} artist:${artist}`, `${title} ${artist}`]) {
    const results = await searchTracks(query, accessToken, 5);
    const wantedTitle = normalize(title);
    const best =
      results.find((r) => normalize(r.name) === wantedTitle) ??
      results.find((r) => normalize(r.name).includes(wantedTitle) || wantedTitle.includes(normalize(r.name))) ??
      null;
    if (best) return best.uri;
  }
  return null;
}

async function createPlaylistOnSpotify(accessToken: string, userId: string, name: string, description: string): Promise<{ id: string; url: string }> {
  const body = JSON.stringify({ name, description, public: false });
  let response = await spotifyFetch(`/users/${encodeURIComponent(userId)}/playlists`, accessToken, { method: "POST", body });
  if (response.status === 404 || response.status === 410) {
    response = await spotifyFetch("/me/playlists", accessToken, { method: "POST", body });
  }
  if (!response.ok) throw new SpotifyError(`Could not create the Spotify playlist (${response.status})`, 502);
  const data = (await response.json()) as { id: string; external_urls?: { spotify?: string } };
  return { id: data.id, url: data.external_urls?.spotify ?? `https://open.spotify.com/playlist/${data.id}` };
}

async function addTracks(accessToken: string, playlistId: string, uris: string[]): Promise<void> {
  for (let i = 0; i < uris.length; i += 100) {
    const body = JSON.stringify({ uris: uris.slice(i, i + 100) });
    let response = await spotifyFetch(`/playlists/${playlistId}/tracks`, accessToken, { method: "POST", body });
    if (response.status === 404 || response.status === 410) {
      response = await spotifyFetch(`/playlists/${playlistId}/items`, accessToken, { method: "POST", body });
    }
    if (!response.ok) throw new SpotifyError(`Could not add songs to the Spotify playlist (${response.status})`, 502);
  }
}

export async function createSpotifyPlaylistForAccount(
  accountId: string,
  input: { name: string; description?: string; tracks: PlaylistTrackInput[] },
): Promise<{ playlistUrl: string; addedCount: number; unmatched: Array<{ title: string; artist: string }> }> {
  const connection = await getConnection(accountId);
  if (!connection) throw new SpotifyError("Spotify is not connected", 409);
  const name = input.name.trim().slice(0, 100) || "Mosaic Beats set";
  const tracks = input.tracks.slice(0, MAX_PLAYLIST_TRACKS);
  if (tracks.length === 0) throw new SpotifyError("The set has no songs");

  const accessToken = await userAccessToken(accountId, connection);
  const matches: Array<string | null> = new Array(tracks.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(MATCH_CONCURRENCY, tracks.length) }, async () => {
      while (next < tracks.length) {
        const index = next++;
        matches[index] = await matchTrack(tracks[index], accessToken).catch(() => null);
      }
    }),
  );
  const uris: string[] = [];
  const unmatched: Array<{ title: string; artist: string }> = [];
  matches.forEach((uri, index) => {
    if (uri && !uris.includes(uri)) uris.push(uri);
    else if (!uri) unmatched.push({ title: tracks[index].title, artist: tracks[index].artist });
  });

  const playlist = await createPlaylistOnSpotify(
    accessToken,
    connection.spotify_user_id,
    name,
    (input.description ?? "Created with Mosaic Beats").slice(0, 300),
  );
  if (uris.length > 0) await addTracks(accessToken, playlist.id, uris);
  logger.info({ added: uris.length, unmatched: unmatched.length }, "Spotify playlist created");
  return { playlistUrl: playlist.url, addedCount: uris.length, unmatched };
}
