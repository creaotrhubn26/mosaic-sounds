import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { json, mockFetch } from "./helpers";

describe("music + Spotify routes", () => {
  let server: Server;
  let base = "";
  beforeAll(async () => {
    const { default: app } = await import("../src/app");
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server?.close());

  it("validates search input", async () => {
    expect((await fetch(`${base}/music/search?provider=tidal&q=x`)).status).toBe(400);
    expect((await fetch(`${base}/music/search?provider=spotify&q=`)).status).toBe(400);
  });

  it("searches Apple Music through the route", async () => {
    const realFetch = globalThis.fetch;
    const mock = mockFetch(
      (url) => url.hostname === "itunes.apple.com" ? json({ results: [{ trackId: 1, trackName: "Song", artistName: "Artist" }] }) : undefined,
      (url, init) => url.hostname === "127.0.0.1" ? realFetch(url, init) : undefined,
    );
    try {
      const res = await fetch(`${base}/music/search?provider=apple_music&q=song&country=no`);
      expect(res.status).toBe(200);
      expect(((await res.json()) as { tracks: unknown[] }).tracks[0]).toMatchObject({ provider: "apple_music", id: "1", title: "Song" });
    } finally {
      mock.restore();
    }
  });

  it("requires sign-in for the Spotify account endpoints", async () => {
    for (const [method, path] of [["GET", "/spotify/status"], ["POST", "/spotify/connect"], ["POST", "/spotify/playlists"], ["DELETE", "/spotify/connection"]]) {
      const res = await fetch(`${base}${path}`, { method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : "{}" });
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it("no longer exposes the old in-memory token routes", async () => {
    expect((await fetch(`${base}/apple-music/status?clientId=x`)).status).toBe(404);
    expect((await fetch(`${base}/spotify/search?clientId=x&q=y`)).status).toBe(404);
  });
});
