import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { pool } from "@workspace/db";

// Guest song requests (QR code at the event), stored in Postgres so every serverless instance
// sees the same data. The host's DJ dashboard holds a random owner secret; the first owner call
// for a session claims it (stores the secret's hash), and every later owner call must match.
// Guests can submit requests and see whether the session is open, but not read the list.

export const MAX_REQUESTS_PER_SESSION = 200;
const REQUEST_TTL_HOURS = 24;

export type GuestRequest = {
  id: string;
  sessionId: string;
  guestName: string;
  song: string;
  artist?: string;
  createdAt: number;
};

export class GuestRequestError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
  }
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;

export function assertSessionId(sessionId: string): string {
  if (!SESSION_ID_PATTERN.test(sessionId)) throw new GuestRequestError("Invalid session id", 400);
  return sessionId;
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

function secretsMatch(secret: string, storedHash: string): boolean {
  const a = Buffer.from(hashSecret(secret), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

// Verifies the owner secret, claiming an unclaimed session on first use.
export async function authorizeOwner(sessionId: string, ownerSecret: string | undefined): Promise<void> {
  const secret = ownerSecret?.trim() ?? "";
  if (secret.length < 16 || secret.length > 200) {
    throw new GuestRequestError("Owner secret required", 401);
  }
  const claim = await pool.query<{ owner_secret_hash: string | null }>(
    `insert into mosaic_beats.guest_request_sessions (session_id, owner_secret_hash)
       values ($1, $2)
     on conflict (session_id) do update
       set owner_secret_hash = coalesce(mosaic_beats.guest_request_sessions.owner_secret_hash, excluded.owner_secret_hash),
           updated_at = now()
     returning owner_secret_hash`,
    [sessionId, hashSecret(secret)],
  );
  const stored = claim.rows[0]?.owner_secret_hash;
  if (!stored || !secretsMatch(secret, stored)) {
    throw new GuestRequestError("Not the owner of this session", 403);
  }
}

export async function getSessionOpen(sessionId: string): Promise<boolean> {
  const result = await pool.query<{ open: boolean }>(
    "select open from mosaic_beats.guest_request_sessions where session_id = $1",
    [sessionId],
  );
  return result.rows[0]?.open ?? true;
}

export async function listRequests(sessionId: string): Promise<GuestRequest[]> {
  const result = await pool.query<{ id: string; session_id: string; guest_name: string; song: string; artist: string | null; created_at: Date }>(
    `select id, session_id, guest_name, song, artist, created_at
       from mosaic_beats.guest_requests
      where session_id = $1 and created_at > now() - make_interval(hours => $2)
      order by created_at asc`,
    [sessionId, REQUEST_TTL_HOURS],
  );
  return result.rows.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    guestName: row.guest_name,
    song: row.song,
    artist: row.artist ?? undefined,
    createdAt: new Date(row.created_at).getTime(),
  }));
}

export async function setSessionOpen(sessionId: string, open: boolean): Promise<void> {
  await pool.query(
    "update mosaic_beats.guest_request_sessions set open = $2, updated_at = now() where session_id = $1",
    [sessionId, open],
  );
}

export async function setSessionOwnerClient(sessionId: string, clientId: string): Promise<void> {
  await pool.query(
    "update mosaic_beats.guest_request_sessions set owner_client_id = $2, updated_at = now() where session_id = $1",
    [sessionId, clientId],
  );
}

export async function getSessionOwnerClient(sessionId: string): Promise<string | null> {
  const result = await pool.query<{ owner_client_id: string | null }>(
    "select owner_client_id from mosaic_beats.guest_request_sessions where session_id = $1",
    [sessionId],
  );
  return result.rows[0]?.owner_client_id ?? null;
}

export async function addRequest(input: {
  sessionId: string;
  guestName: string;
  song: string;
  artist?: string;
}): Promise<GuestRequest> {
  if (!(await getSessionOpen(input.sessionId))) {
    throw new GuestRequestError("Requests are currently closed", 403);
  }

  // Old requests are only shown for 24 h; clean them up as new ones arrive.
  await pool.query(
    "delete from mosaic_beats.guest_requests where created_at < now() - make_interval(hours => $1)",
    [REQUEST_TTL_HOURS],
  );

  const count = await pool.query<{ count: string }>(
    "select count(*)::text as count from mosaic_beats.guest_requests where session_id = $1",
    [input.sessionId],
  );
  if (Number(count.rows[0]?.count ?? 0) >= MAX_REQUESTS_PER_SESSION) {
    throw new GuestRequestError("Request limit reached", 429);
  }

  const request: GuestRequest = {
    id: `${Date.now()}-${randomBytes(4).toString("hex")}`,
    sessionId: input.sessionId,
    guestName: input.guestName,
    song: input.song,
    artist: input.artist,
    createdAt: Date.now(),
  };
  await pool.query(
    `insert into mosaic_beats.guest_requests (id, session_id, guest_name, song, artist)
       values ($1, $2, $3, $4, $5)`,
    [request.id, request.sessionId, request.guestName, request.song, request.artist ?? null],
  );
  return request;
}

export async function deleteRequest(sessionId: string, id: string): Promise<void> {
  await pool.query("delete from mosaic_beats.guest_requests where session_id = $1 and id = $2", [sessionId, id]);
}
