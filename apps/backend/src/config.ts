import path from "node:path";
import { randomBytes } from "node:crypto";
import dotenv from "dotenv";

// Bun already reads .env from the working directory; these cover the monorepo layouts.
dotenv.config({ path: path.resolve(import.meta.dir, "../.env"), quiet: true });
dotenv.config({ path: path.resolve(import.meta.dir, "../../.env"), quiet: true });

const production = process.env.NODE_ENV === "production";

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
  /** Where the web app lives; Google sign-in returns here. */
  frontendUrl: (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, ""),
  /** This server's public address; Google calls back to `${publicUrl}/oauth`. */
  publicUrl: (process.env.PUBLIC_URL || "http://127.0.0.1:8000").replace(/\/$/, ""),
  googleClientId: process.env.CLIENT_ID,
  googleClientSecret: process.env.CLIENT_SECRET,
  databasePath:
    process.env.DATABASE_PATH || path.resolve(import.meta.dir, "db/tako.sqlite"),
  /** Browsers allowed to call the API. Development also accepts any local port. */
  origins: process.env.CORS_ORIGINS?.split(",").map((origin) => origin.trim()),
};
