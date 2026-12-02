import { pool } from "@workspace/db";

// Removes everything we store server-side for a Clerk account: the synced profile, the
// YouTube connection and, when known, the anonymous device profiles that hold a copy of the
// account's state (the device's profile is overwritten with the merged state on sign-in).
export async function deleteAccountData(accountId: string, clientIds: string[] = []): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from mosaic_beats.youtube_connections where account_id = $1", [accountId]);
    await client.query("delete from mosaic_beats.account_profiles where account_id = $1", [accountId]);
    if (clientIds.length > 0) {
      await client.query("delete from mosaic_beats.client_profiles where client_id = any($1::text[])", [clientIds]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
