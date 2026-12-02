import type { Config } from "@netlify/functions";
import { GetAiPicksBody } from "@workspace/api-zod";
import { AiPicksUnavailableError, getAiPicks } from "../../src/lib/ai-picks";

// POST /api/ai/picks in production. A separate function (excluded from api.mts) so the paid
// Claude call gets its own rate limit per visitor IP without limiting the rest of the API.
export default async (req: Request) => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = GetAiPicksBody.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid AI picks request" }, { status: 400 });
  }

  try {
    return Response.json(await getAiPicks(parsed.data));
  } catch (error) {
    if (error instanceof AiPicksUnavailableError) {
      console.warn(`AI picks unavailable: ${error.message}`);
      return Response.json({ error: "AI picks unavailable" }, { status: 503 });
    }
    console.error("AI picks failed", error);
    return Response.json({ error: "AI picks failed" }, { status: 500 });
  }
};

export const config: Config = {
  path: "/api/ai/picks",
  method: "POST",
  // 20 requests per minute per IP; the app calls this once per "AI picks" tap and caches results.
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
