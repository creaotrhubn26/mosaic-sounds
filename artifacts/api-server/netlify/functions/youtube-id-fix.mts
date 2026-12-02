import type { Config, Context } from "@netlify/functions";

// Daily trigger for the YouTube-ID fixer. Scheduled functions are limited to 30 s, so this only
// starts the background function, which may run for up to 15 minutes.
// 04:17 UTC = 05:17/06:17 Norwegian time, outside peak hours.
export default async (_req: Request, context: Context) => {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    console.error("CRON_SECRET is not set; skipping the YouTube-ID fix");
    return;
  }

  const target = new URL("/.netlify/functions/youtube-id-fix-background", context.site.url);
  const response = await fetch(target, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
  });
  console.log(`Started YouTube-ID fix: ${response.status}`);
};

export const config: Config = {
  schedule: "17 4 * * *",
};
