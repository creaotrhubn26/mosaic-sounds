// Pre-bundles the Netlify functions into self-contained ESM files in netlify/functions-dist,
// which netlify.toml points Netlify at. Netlify's own bundler would only trace files, and the
// workspace packages (@workspace/db, @workspace/api-zod) export TypeScript source that must be
// compiled. Run via `pnpm --filter @workspace/api-server build:netlify`.
import { readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";

const artifactDir = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(artifactDir, "netlify/functions");
const outDir = path.join(artifactDir, "netlify/functions-dist");

await rm(outDir, { recursive: true, force: true });

const entryPoints = readdirSync(srcDir)
  .filter((file) => file.endsWith(".mts"))
  .map((file) => path.join(srcDir, file));

await esbuild({
  entryPoints,
  platform: "node",
  target: "node24",
  bundle: true,
  format: "esm",
  outdir: outDir,
  outExtension: { ".js": ".mjs" },
  logLevel: "info",
  // pg only requires its optional native binding when asked to; it is not installed.
  external: ["pg-native"],
  // Bundled CommonJS dependencies (express, pg, pino) call require() for Node built-ins.
  banner: {
    js: `import { createRequire as __mbCreateRequire } from "node:module";
const require = __mbCreateRequire(import.meta.url);`,
  },
});
