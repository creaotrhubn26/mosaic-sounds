// Builds everything the Netlify site serves into ./netlify-dist:
//   /               commercial-video (landing page)
//   /dj-dashboard/  DJ dashboard — the mobile app links here (see app/set/[id].tsx)
//   /api/*          the API as Netlify functions, pre-bundled into
//                   artifacts/api-server/netlify/functions-dist
// Run from the repo root: `pnpm run build:netlify` (Netlify does this via netlify.toml).
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "netlify-dist");

function run(command, env = {}) {
  console.log(`\n$ ${command}`);
  execSync(command, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
}

// On Netlify, fail early instead of deploying a dashboard that throws on load.
if (process.env.NETLIFY === "true" && !process.env.VITE_CLERK_PUBLISHABLE_KEY) {
  console.error("VITE_CLERK_PUBLISHABLE_KEY is not set (Netlify → Project configuration → Environment variables).");
  process.exit(1);
}

// The generated API client/validators are not committed; the API function and web apps import them.
run("pnpm --filter @workspace/api-spec codegen");
run("pnpm run typecheck");
run("pnpm --filter @workspace/api-server build:netlify");
run("pnpm --filter @workspace/commercial-video build", { BASE_PATH: "/" });
run("pnpm --filter @workspace/dj-dashboard build", { BASE_PATH: "/dj-dashboard/" });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(path.join(root, "artifacts/commercial-video/dist/public"), out, { recursive: true });
cpSync(path.join(root, "artifacts/dj-dashboard/dist/public"), path.join(out, "dj-dashboard"), { recursive: true });
console.log(`\nNetlify site assembled in ${path.relative(root, out)}/`);
