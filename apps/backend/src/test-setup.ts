// Loaded before every test file (see bunfig.toml). Bun shares modules between
// files, so the environment has to be set once, before anything reads it.
process.env.DATABASE_PATH = ":memory:";
process.env.JWT_SECRET = "test-secret";
process.env.AUTH_RATE_LIMIT = "0";
for (const name of ["CLIENT_ID", "CLIENT_SECRET", "APPLE_SERVICES_ID", "APPLE_BUNDLE_ID", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"])
  delete process.env[name];
