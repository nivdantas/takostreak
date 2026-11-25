import path from "node:path";
import { randomBytes } from "node:crypto";
import dotenv from "dotenv";

// Bun already reads .env from the working directory; these cover the monorepo layouts.
dotenv.config({ path: path.resolve(import.meta.dir, "../.env"), quiet: true });
dotenv.config({ path: path.resolve(import.meta.dir, "../../.env"), quiet: true });

const production = process.env.NODE_ENV === "production";
const trim = (value: string | undefined) => value?.trim() || undefined;

function jwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (production) throw new Error("JWT_SECRET is required in production");
  console.warn(
    "JWT_SECRET is not set: using a temporary secret. Sessions end when the server restarts.",
  );
  return randomBytes(32).toString("hex");
}

export const config = {
  production,
  port: Number(process.env.PORT) || 8000,
  jwtSecret: jwtSecret(),
  /** Where the web app lives; sign-in providers and invite links return here. */
  frontendUrl: (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, ""),
  /** This server's public address; providers call back to `${publicUrl}/oauth…`. */
  publicUrl: (process.env.PUBLIC_URL || "http://127.0.0.1:8000").replace(/\/$/, ""),
  databasePath:
    process.env.DATABASE_PATH || path.resolve(import.meta.dir, "db/tako.sqlite"),
  /** Extra browsers allowed to call the API, besides FRONTEND_URL (and local addresses in development). */
  origins: (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean),
  /** Attempts per address per 10 minutes on sign-in routes. 0 turns it off. */
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT ?? 30),

  google: {
    clientId: trim(process.env.CLIENT_ID),
    clientSecret: trim(process.env.CLIENT_SECRET),
  },
  apple: {
    /** Services ID, the client_id for web sign-in. */
    servicesId: trim(process.env.APPLE_SERVICES_ID),
    /** The iOS app's bundle ID, the audience of tokens from the app. */
    bundleId: trim(process.env.APPLE_BUNDLE_ID),
    /** With a Sign in with Apple key, tokens are revoked when an account is deleted. */
    teamId: trim(process.env.APPLE_TEAM_ID),
    keyId: trim(process.env.APPLE_KEY_ID),
    privateKey: trim(process.env.APPLE_PRIVATE_KEY)?.replace(/\\n/g, "\n"),
  },
  push: {
    publicKey: trim(process.env.VAPID_PUBLIC_KEY),
    privateKey: trim(process.env.VAPID_PRIVATE_KEY),
    subject: trim(process.env.VAPID_SUBJECT) || "mailto:hello@takostreak.app",
  },
};
