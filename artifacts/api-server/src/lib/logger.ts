import pino from "pino";

// Pretty-printing runs in a worker thread, which doesn't survive bundling into a serverless
// function. Only use it for local development (`pnpm dev` sets NODE_ENV=development); Netlify
// doesn't set NODE_ENV for functions, so anything else logs plain JSON.
const isProduction = process.env.NODE_ENV !== "development";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "res.headers['set-cookie']",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});
