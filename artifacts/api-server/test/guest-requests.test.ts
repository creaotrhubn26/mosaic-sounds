import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasTestDatabase } from "./helpers";

// Exercises the real Express routes against the test database (serverless-safe storage).
describe.skipIf(!hasTestDatabase)("guest requests (Postgres)", () => {
  let server: Server;
  let base = "";
  const sessionId = `mb-test-${Date.now()}`;
  const owner = { "x-owner-secret": "owner-secret-0123456789abcdef", "content-type": "application/json" };

  beforeAll(async () => {
    const { default: app } = await import("../src/app");
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server?.close());

  const post = (body: unknown) => fetch(`${base}/guest-requests`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("lets the host claim the session, read requests and delete them", async () => {
    expect((await fetch(`${base}/guest-requests/${sessionId}`, { headers: owner })).status).toBe(200); // claims
    expect((await post({ sessionId, guestName: "Ola", song: "Morni", artist: "Sunidhi" })).status).toBe(200);

    const asGuest = await (await fetch(`${base}/guest-requests/${sessionId}`)).json();
    expect(asGuest).toEqual({ open: true }); // guests don't see other guests' requests

    type HostView = { open: boolean; requests: Array<{ id: string; guestName: string; song: string; artist?: string }> };
    const asHost = (await (await fetch(`${base}/guest-requests/${sessionId}`, { headers: owner })).json()) as HostView;
    expect(asHost.requests).toHaveLength(1);
    expect(asHost.requests[0]).toMatchObject({ guestName: "Ola", song: "Morni", artist: "Sunidhi" });

    const id = asHost.requests[0].id;
    expect((await fetch(`${base}/guest-requests/${sessionId}/${id}`, { method: "DELETE" })).status).toBe(401);
    expect((await fetch(`${base}/guest-requests/${sessionId}/${id}`, { method: "DELETE", headers: { "x-owner-secret": "someone-else-0123456789" } })).status).toBe(403);
    expect((await fetch(`${base}/guest-requests/${sessionId}/${id}`, { method: "DELETE", headers: owner })).status).toBe(200);
    expect(((await (await fetch(`${base}/guest-requests/${sessionId}`, { headers: owner })).json()) as HostView).requests).toHaveLength(0);
  });

  it("only the host can close the session, and closed sessions reject requests", async () => {
    const close = (headers: Record<string, string>) => fetch(`${base}/guest-requests/${sessionId}/open`, { method: "PATCH", headers, body: JSON.stringify({ open: false }) });
    expect((await close({ "content-type": "application/json" })).status).toBe(401);
    expect((await close(owner)).status).toBe(200);
    expect((await post({ sessionId, song: "Late request" })).status).toBe(403);
    expect(await (await fetch(`${base}/guest-requests/${sessionId}`)).json()).toEqual({ open: false });
  });

  it("validates input", async () => {
    expect((await post({ sessionId, song: "" })).status).toBe(400);
    expect((await post({ sessionId: "bad id!", song: "x" })).status).toBe(400);
  });
});
