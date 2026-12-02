import { describe, expect, it } from "vitest";
import { pool } from "@workspace/db";
import { deleteAccountData, recordAccountDevice } from "../src/lib/account-deletion";
import { hasTestDatabase } from "./helpers";

describe.skipIf(!hasTestDatabase)("account deletion (Postgres)", () => {
  it("removes the account and every device copy it was synced to", async () => {
    const accountId = `user_del_${Date.now()}`;
    const phone = `mb_phone_${Date.now()}`;
    const tablet = `mb_tablet_${Date.now()}`;
    const stranger = `mb_other_${Date.now()}`;
    for (const clientId of [phone, tablet, stranger]) {
      await pool.query("insert into mosaic_beats.client_profiles (client_id, state) values ($1, '{}'::jsonb)", [clientId]);
      await pool.query("insert into mosaic_beats.push_tokens (client_id, token) values ($1, 'ExponentPushToken[x]')", [clientId]);
    }
    await pool.query("insert into mosaic_beats.account_profiles (account_id, state) values ($1, '{}'::jsonb)", [accountId]);
    await recordAccountDevice(accountId, phone);
    await recordAccountDevice(accountId, tablet);

    await deleteAccountData(accountId);

    const left = async (table: string, column: string, ids: string[]) =>
      (await pool.query(`select count(*)::int as n from mosaic_beats.${table} where ${column} = any($1::text[])`, [ids])).rows[0].n;
    expect(await left("account_profiles", "account_id", [accountId])).toBe(0);
    expect(await left("client_profiles", "client_id", [phone, tablet])).toBe(0);
    expect(await left("push_tokens", "client_id", [phone, tablet])).toBe(0);
    expect(await left("account_devices", "account_id", [accountId])).toBe(0);
    expect(await left("client_profiles", "client_id", [stranger])).toBe(1); // other users untouched
  });
});
