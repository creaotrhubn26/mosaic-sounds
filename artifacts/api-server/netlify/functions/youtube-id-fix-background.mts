import type { Config } from "@netlify/functions";
import { runYouTubeIdFixCron } from "../../src/lib/youtube-id-fix";

// Runs the quota-bounded YouTube-ID fix (up to ~90 searches). Started by the scheduled
// function youtube-id-fix; protected by CRON_SECRET because background functions are
// reachable by URL. The caller gets 202 immediately; the result is only logged.
export default async (req: Request) => {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    console.warn("Rejected YouTube-ID fix request without a valid CRON_SECRET");
    return;
  }

  const result = await runYouTubeIdFixCron();
  console.log("YouTube-ID fix completed", JSON.stringify(result));
};

export const config: Config = {
  background: true,
};
