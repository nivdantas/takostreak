import express from "express";
import { requireUser } from "../auth";
import { config } from "../config";
import { db } from "../db";
import { pushReady } from "../push";
import type { AuthedRequest } from "../auth";
import type { Request, Response } from "express";

/** Web push for reminders in the browser. The iPhone app schedules its own. */
const router = express.Router();

router.get("/key", (_req: Request, res: Response) => {
  if (!pushReady()) return res.status(503).json({ error: "Reminders aren't set up on this server." });
  res.json({ publicKey: config.push.publicKey });
});

/** Push services browsers actually use. Anything else is refused, so the server never posts to arbitrary hosts. */
const PUSH_SERVICES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];
const MAX_DEVICES = 10;

export function isPushService(endpoint: string) {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
    return PUSH_SERVICES.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

router.post("/subscriptions", requireUser, (req: AuthedRequest, res: Response) => {
  const endpoint = req.body?.endpoint;
  const keys = req.body?.keys;
  if (
    typeof endpoint !== "string" ||
    endpoint.length > 1000 ||
    !isPushService(endpoint) ||
    typeof keys?.p256dh !== "string" ||
    keys.p256dh.length > 200 ||
    typeof keys?.auth !== "string" ||
    keys.auth.length > 100
  )
    return res.status(400).json({ error: "That isn't a push subscription." });
  db.transaction(() => {
    db.query(
      `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES (?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    ).run(endpoint, req.user!.id, keys.p256dh, keys.auth);
    // Keep the most recent devices only.
    db.query(
      `DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint NOT IN (
         SELECT endpoint FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC, endpoint LIMIT ?)`,
    ).run(req.user!.id, req.user!.id, MAX_DEVICES);
  })();
  res.status(201).json({ message: "Subscribed" });
});

router.delete("/subscriptions", requireUser, (req: AuthedRequest, res: Response) => {
  db.query("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").run(
    String(req.body?.endpoint ?? ""),
    req.user!.id,
  );
  res.status(204).end();
});

export default router;
