import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { searchMusic } from "../src/lib/music-search";
import { json, mockFetch } from "./helpers";

describe("music catalogue search", () => {
  let restore: () => void = () => {};
  beforeEach(() => {
    process.env.SPOTIFY_CLIENT_ID = "cid";
    process.env.SPOTIFY_CLIENT_SECRET = "secret";
  });
  afterEach(() => restore());

  it("maps Apple Music (iTunes Search) results with link, preview and large artwork", async () => {
    const mock = mockFetch((url) => url.hostname === "itunes.apple.com" ? json({ results: [{
      trackId: 42, trackName: "Morni", artistName: "Sunidhi Chauhan", collectionName: "Album",
      artworkUrl100: "https://is1.example/abc/100x100bb.jpg", previewUrl: "https://audio.example/p.m4a",
      trackViewUrl: "https://music.apple.com/no/album/x?i=42", trackTimeMillis: 200000,
    }, { trackName: "missing id" }] }) : undefined);
    restore = mock.restore;
    const tracks = await searchMusic("apple_music", "morni", "no");
    expect(mock.calls[0].url.searchParams.get("country")).toBe("no");
    expect(tracks).toEqual([{
      provider: "apple_music", id: "42", title: "Morni", artist: "Sunidhi Chauhan", album: "Album",
      artworkUrl: "https://is1.example/abc/600x600bb.jpg", previewUrl: "https://audio.example/p.m4a",
      url: "https://music.apple.com/no/album/x?i=42", durationMs: 200000,
    }]);
  });

  it("searches Spotify with an app token (client credentials) and maps tracks", async () => {
    const mock = mockFetch(
      (url, init) => url.href === "https://accounts.spotify.com/api/token"
        ? (expect(String(init.body)).toContain("grant_type=client_credentials"), json({ access_token: "app-token", expires_in: 3600 }))
        : undefined,
      (url, init) => url.pathname === "/v1/search"
        ? (expect((init.headers as Record<string, string>).authorization).toBe("Bearer app-token"), json({ tracks: { items: [{
          id: "sp1", name: "Mundian To Bach Ke", uri: "spotify:track:sp1", artists: [{ name: "Panjabi MC" }],
          album: { name: "Legalised", images: [{ url: "https://i.scdn.co/a.jpg" }] }, preview_url: null,
          external_urls: { spotify: "https://open.spotify.com/track/sp1" }, duration_ms: 240000,
        }] } }))
        : undefined,
    );
    restore = mock.restore;
    const tracks = await searchMusic("spotify", "mundian", "us");
    expect(tracks[0]).toMatchObject({ provider: "spotify", id: "sp1", artist: "Panjabi MC", previewUrl: null, url: "https://open.spotify.com/track/sp1" });
  });
});
