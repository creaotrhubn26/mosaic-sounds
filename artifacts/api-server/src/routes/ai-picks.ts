import { Router, type IRouter } from "express";
import { GetAiPicksBody } from "@workspace/api-zod";
import { AiPicksUnavailableError, getAiPicks } from "../lib/ai-picks";

// POST /api/ai/picks — used by the local dev server. In production Netlify routes this path to
// its own rate-limited function (netlify/functions/ai-picks.mts), which shares src/lib/ai-picks.
const router: IRouter = Router();

router.post("/ai/picks", async (req, res) => {
  const parsed = GetAiPicksBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid AI picks request" });
    return;
  }

  try {
    res.json(await getAiPicks(parsed.data));
  } catch (error) {
    if (error instanceof AiPicksUnavailableError) {
      req.log.warn({ reason: error.message }, "AI picks unavailable");
      res.status(503).json({ error: "AI picks unavailable" });
      return;
    }
    throw error;
  }
});

export default router;
