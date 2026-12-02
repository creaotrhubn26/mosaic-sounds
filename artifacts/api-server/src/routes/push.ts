import { Router } from "express";
import { z } from "zod";
import { pool } from "@workspace/db";

// Expo push tokens per device, stored in Postgres (serverless instances share no memory).
const router = Router();

const PushTokenSchema = z.object({
  clientId: z.string().min(1).max(200),
  token: z.string().min(1).max(300),
  platform: z.enum(["ios", "android", "web"]).optional(),
});

router.post("/push/register", async (req, res) => {
  const parsed = PushTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
  }
  const { clientId, token, platform } = parsed.data;
  await pool.query(
    `insert into mosaic_beats.push_tokens (client_id, token, platform, updated_at)
       values ($1, $2, $3, now())
     on conflict (client_id) do update set token = excluded.token, platform = excluded.platform, updated_at = now()`,
    [clientId, token, platform ?? null],
  );
  return res.json({ ok: true });
});

router.delete("/push/register/:clientId", async (req, res) => {
  await pool.query("delete from mosaic_beats.push_tokens where client_id = $1", [req.params.clientId]);
  res.json({ ok: true });
});

export async function sendPushNotification(params: {
  clientId: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const stored = await pool.query<{ token: string }>(
      "select token from mosaic_beats.push_tokens where client_id = $1",
      [params.clientId],
    );
    const token = stored.rows[0]?.token;
    if (!token) return false;

    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        to: token,
        title: params.title,
        body: params.body,
        data: params.data ?? {},
        sound: "default",
        priority: "high",
      }),
      signal: AbortSignal.timeout(8000),
    });
    const result = (await response.json()) as { data?: { status?: string } };
    return result?.data?.status === "ok";
  } catch (err) {
    console.warn("Push notification failed:", err);
    return false;
  }
}

export default router;
