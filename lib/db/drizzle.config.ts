import { defineConfig } from "drizzle-kit";
import path from "path";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL, ensure the database is provisioned");
}

export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  dialect: "postgresql",
  // All tables live in the mosaic_beats schema; drizzle-kit only manages "public" by default.
  schemaFilter: ["mosaic_beats"],
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});
