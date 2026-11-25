import jwt from "jsonwebtoken";
import { config } from "./config";
import { db } from "./db";
import type { UserRow } from "./db";
import type { NextFunction, Request, Response } from "express";

export interface AuthedRequest extends Request {
  user?: UserRow;
}

/**
 * Sessions carry the user's token version: changing the password or deleting
 * the account bumps or removes it, which ends every other session.
 */
export const signToken = (user: Pick<UserRow, "id" | "email" | "token_version">) =>
  jwt.sign({ id: user.id, email: user.email, v: user.token_version }, config.jwtSecret, {
    expiresIn: "30d",
  });

/** Requires `Authorization: Bearer <token>` and attaches the user. */
export function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const [scheme, token] = (req.headers.authorization ?? "").split(" ");
  if (scheme !== "Bearer" || !token) return res.status(401).json({ error: "Unauthorized" });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (typeof payload !== "object" || typeof payload.id !== "number")
      throw new Error("Malformed session");
    const user = db.query("SELECT * FROM users WHERE id = ?").get(payload.id) as UserRow | null;
    if (!user || user.token_version !== (payload.v ?? 0)) throw new Error("Session ended");
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Unauthorized" });
  }
}

const WINDOW = 600_000;
const buckets = new Map<string, Array<number>>();

/** Records an attempt for `key`; false once the key used up its attempts this window. */
function allow(key: string, limit: number) {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((time) => now - time < WINDOW);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return false;
  }
  recent.push(now);
  buckets.set(key, recent);
  if (buckets.size > 20_000) {
    // Forget idle keys only; never reset the ones still counting.
    for (const [bucket, times] of buckets)
      if (!times.some((time) => now - time < WINDOW)) buckets.delete(bucket);
  }
  return true;
}

/** IPv6 clients usually control a whole /64, so they share one bucket. */
function addressKey(ip: string | undefined) {
  if (!ip) return "unknown";
  const plain = ip.replace(/^::ffff:/, "");
  if (!plain.includes(":")) return plain;
  const groups = plain.split("::")[0]!.split(":");
  return `${groups.slice(0, 4).join(":")}::/64`;
}

const tooMany = (res: Response) => {
  res.setHeader("Retry-After", "600");
  return res.status(429).json({ error: "Too many attempts. Try again in a few minutes." });
};

/** Limits sign-in attempts per address, and per email address on login. */
export function rateLimit(req: Request, res: Response, next: NextFunction) {
  const limit = config.authRateLimit;
  if (!limit) return next();
  if (!allow(`ip:${addressKey(req.ip)}`, limit)) return tooMany(res);
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (email && !allow(`email:${email}`, limit)) return tooMany(res);
  next();
}

/** Limits routes that check the current password, per account and per address. */
export function passwordRateLimit(req: AuthedRequest, res: Response, next: NextFunction) {
  const limit = config.authRateLimit;
  if (!limit) return next();
  if (!allow(`user:${req.user!.id}`, limit) || !allow(`ip:${addressKey(req.ip)}`, limit))
    return tooMany(res);
  next();
}
