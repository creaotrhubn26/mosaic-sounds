import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { pool } from "@workspace/db";
import { decryptSecret, encryptSecret } from "../src/lib/secure-tokens";
import { createSpotifyPlaylistForAccount } from "../src/lib/spotify";
import { hasTestDatabase, json, mockFetch } from "./helpers";

describe.skipIf(!hasTestDatabase)("Spotify playlist export (Postgres + mocked Spotify)", () => {
  const accountId = `user_test_${Date.now()}`;
  let restore: () => void = () => {};
  afterEach(() => restore());

  beforeAll(async () => {
    process.env.SPOTIFY_CLIENT_ID = "cid";
    process.env.SPOTIFY_CLIENT_SECRET = "secret";
    await pool.query(
      `insert into mosaic_beats.spotify_connections (account_id, encrypted_refresh_token, spotify_user_id, display_name)
         values ($1, $2, 'spotify-user', 'Test')`,
      [accountId, encryptSecret("old-refresh")],
    );
  });

  it("matches songs, falls back to newer endpoints, reports unmatched and rotates the token", async () => {
    const created: string[] = [];
    let added: string[] = [];
    const mock = mockFetch(
      (url, init) => url.href === "https://accounts.spotify.com/api/token"
        ? (expect(String(init.body)).toContain("refresh_token=old-refresh"), json({ access_token: "user-token", expires_in: 3600, refresh_token: "new-refresh" }))
        : undefined,
      (url) => url.pathname === "/v1/search"
        ? json({ tracks: { items: (url.searchParams.get("q") ?? "").toLowerCase().includes("morni")
          ? [{ id: "m1", name: "Morni", uri: "spotify:track:m1", artists: [{ name: "Sunidhi Chauhan" }] }]
          : [] } })
        : undefined,
      (url) => url.pathname === "/v1/users/spotify-user/playlists" ? new Response(null, { status: 404 }) : undefined,
      (url) => url.pathname === "/v1/me/playlists"
        ? (created.push("me"), json({ id: "pl1", external_urls: { spotify: "https://open.spotify.com/playlist/pl1" } }, 201))
        : undefined,
      (url, init) => url.pathname === "/v1/playlists/pl1/tracks"
        ? (added = JSON.parse(String(init.body)).uris, json({ snapshot_id: "x" }, 201))
        : undefined,
    );
    restore = mock.restore;

    const result = await createSpotifyPlaylistForAccount(accountId, {
      name: "Baraat",
      tracks: [{ title: "Morni", artist: "Sunidhi Chauhan" }, { title: "Unknown Song", artist: "Nobody" }],
    });
    expect(result).toEqual({ playlistUrl: "https://open.spotify.com/playlist/pl1", addedCount: 1, unmatched: [{ title: "Unknown Song", artist: "Nobody" }] });
    expect(created).toEqual(["me"]);
    expect(added).toEqual(["spotify:track:m1"]);

    const stored = await pool.query<{ encrypted_refresh_token: string }>("select encrypted_refresh_token from mosaic_beats.spotify_connections where account_id = $1", [accountId]);
    expect(decryptSecret(stored.rows[0].encrypted_refresh_token)).toBe("new-refresh");
  });

  it("refuses accounts that haven't connected Spotify", async () => {
    await expect(createSpotifyPlaylistForAccount("user_not_connected", { name: "x", tracks: [{ title: "a", artist: "b" }] }))
      .rejects.toThrow(/not connected/);
  });
});
