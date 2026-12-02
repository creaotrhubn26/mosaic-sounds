import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    // Database tests share one Postgres; run files one at a time.
    fileParallelism: false,
  },
});
