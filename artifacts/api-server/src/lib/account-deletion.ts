import { pool } from "@workspace/db";

// Remembers which devices (anonymous client ids) an account has been used on. Called whenever a
// signed-in request carries an X-Client-Id, so account deletion can remove every device's copy.
export async function recordAccountDevice(accountId: string, clientId: string): Promise<void> {
  await pool.query(
    `insert into mosaic_beats.account_devices (account_id, client_id, last_seen_at)
       values ($1, $2, now())
     on conflict (account_id, client_id) do update set last_seen_at = now()`,
    [accountId, clientId],
  );
}

// Removes everything we store server-side for a Clerk account: the synced profile, the YouTube
// and Spotify connections, and — for every device the account was used on (plus the calling
// device) — the anonymous device profile, which holds a copy of the account state, and its
// push token.
export async function deleteAccountData(accountId: string, extraClientIds: string[] = []): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const devices = await client.query<{ client_id: string }>(
      "select client_id from mosaic_beats.account_devices where account_id = $1",
      [accountId],
    );
    const clientIds = [...new Set([...devices.rows.map((row) => row.client_id), ...extraClientIds])];
    await client.query("delete from mosaic_beats.youtube_connections where account_id = $1", [accountId]);
    await client.query("delete from mosaic_beats.spotify_connections where account_id = $1", [accountId]);
    await client.query("delete from mosaic_beats.account_profiles where account_id = $1", [accountId]);
    if (clientIds.length > 0) {
      await client.query("delete from mosaic_beats.client_profiles where client_id = any($1::text[])", [clientIds]);
      await client.query("delete from mosaic_beats.push_tokens where client_id = any($1::text[])", [clientIds]);
    }
    await client.query("delete from mosaic_beats.account_devices where account_id = $1", [accountId]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
