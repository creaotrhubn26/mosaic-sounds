// @workspace/db refuses to load without DATABASE_URL. Database tests use TEST_DATABASE_URL
// (a disposable Postgres with the schema pushed) and are skipped when it isn't set.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgresql://unused:unused@127.0.0.1:1/unused";
process.env.SESSION_SECRET ??= "test-session-secret-that-is-long-enough";
process.env.LOG_LEVEL ??= "silent";
