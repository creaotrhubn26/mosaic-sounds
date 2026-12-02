import { Router, type IRouter, type Request, type Response } from "express";
import { CreateSpotifyPlaylistBody, SearchMusicQueryParams, StartSpotifyConnectBody } from "@workspace/api-zod";
import { AuthenticationError, getAccountFromAuthorizationHeader, resolveAuthRedirectUri } from "../lib/auth";
import { MusicSearchError, searchMusic } from "../lib/music-search";
import {
  appRedirectFromState,
  buildSpotifyConnectUrl,
  completeSpotifyConnect,
  createSpotifyPlaylistForAccount,
  disconnectSpotify,
  getSpotifyStatus,
  spotifyCallbackUri,
  SpotifyError,
} from "../lib/spotify";

// Music catalogue search (public) and the Spotify account connection + playlist export
// (signed-in Clerk account; tokens stored encrypted in Postgres — see lib/spotify.ts).
const router: IRouter = Router();

function requestOrigin(req: Request): string {
  const proto = (req.header("x-forwarded-proto") ?? req.protocol ?? "https").split(",")[0].trim();
  const host = (req.header("x-forwarded-host") ?? req.header("host") ?? "").split(",")[0].trim();
  return `${proto}://${host}`;
}

async function requireAccount(req: Request) {
  const account = await getAccountFromAuthorizationHeader(req.header("authorization") ?? undefined);
  if (!account) throw new AuthenticationError("Sign in to connect Spotify");
  return account;
}

function sendError(res: Response, error: unknown) {
  if (error instanceof AuthenticationError) return res.status(401).json({ error: error.message });
  if (error instanceof SpotifyError || error instanceof MusicSearchError) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  throw error;
}

function withParams(url: string, params: Record<string, string>): string {
  const target = new URL(url);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return target.toString();
}

router.get("/music/search", async (req, res) => {
  const parsed = SearchMusicQueryParams.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Invalid search" });
  try {
    const tracks = await searchMusic(parsed.data.provider, parsed.data.q.trim(), parsed.data.country ?? "us");
    res.set("cache-control", "public, max-age=300");
    return res.json({ tracks });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post("/spotify/connect", async (req, res) => {
  try {
    const account = await requireAccount(req);
    const parsed = StartSpotifyConnectBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "redirectUri is required" });
    const startUrl = buildSpotifyConnectUrl(
      account.accountId,
      resolveAuthRedirectUri(parsed.data.redirectUri),
      spotifyCallbackUri(requestOrigin(req)),
    );
    return res.json({ startUrl });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get("/spotify/callback", async (req, res) => {
  const rawState = typeof req.query.state === "string" ? req.query.state : undefined;
  const appRedirect = appRedirectFromState(rawState);
  try {
    if (typeof req.query.error === "string") throw new SpotifyError(req.query.error);
    const code = typeof req.query.code === "string" ? req.query.code : "";
    if (!code || !rawState) throw new SpotifyError("Missing Spotify response");
    const result = await completeSpotifyConnect(code, rawState, spotifyCallbackUri(requestOrigin(req)));
    if (appRedirect) return res.redirect(withParams(appRedirect, { spotify_connected: "1", name: result.displayName ?? "" }));
    return res.json({ connected: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Spotify connection failed";
    if (appRedirect) return res.redirect(withParams(appRedirect, { error: message }));
    return res.status(error instanceof SpotifyError ? error.statusCode : 500).json({ error: message });
  }
});

router.get("/spotify/status", async (req, res) => {
  try {
    const account = await requireAccount(req);
    return res.json(await getSpotifyStatus(account.accountId));
  } catch (error) {
    return sendError(res, error);
  }
});

router.delete("/spotify/connection", async (req, res) => {
  try {
    const account = await requireAccount(req);
    await disconnectSpotify(account.accountId);
    return res.json({ ok: true });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post("/spotify/playlists", async (req, res) => {
  try {
    const account = await requireAccount(req);
    const parsed = CreateSpotifyPlaylistBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid playlist" });
    return res.json(await createSpotifyPlaylistForAccount(account.accountId, parsed.data));
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
