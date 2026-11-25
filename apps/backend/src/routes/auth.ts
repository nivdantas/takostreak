import bcrypt from "bcryptjs";
import express from "express";
import { AccountConflict, EMAIL, publicUser, socialAccount } from "../accounts";
import { refreshTokenFor, revoke, verifyIdentityToken } from "../apple";
import { passwordRateLimit, rateLimit, requireUser, signToken } from "../auth";
import { config } from "../config";
import { db } from "../db";
import { isTimeZone } from "../days";
import { dissolveOrphans } from "../shares";
import type { AuthedRequest } from "../auth";
import type { UserRow } from "../db";
import type { Request, Response } from "express";

const router = express.Router();
// Compared against when the email is unknown, so both failures take as long.
const PLACEHOLDER_HASH = bcrypt.hashSync("tako-placeholder", 10);

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const secret = (value: unknown) => (typeof value === "string" ? value : "");
const passwordProblem = (password: string) =>
  password.length < 8 || password.length > 72
    ? "Use a password between 8 and 72 characters."
    : null;

/** Devices report their time zone on sign-in, so days and reminders follow the user. */
function adoptTimeZone(user: UserRow, timezone: unknown) {
  if (isTimeZone(timezone) && timezone !== user.timezone) {
    db.query("UPDATE users SET timezone = ? WHERE id = ?").run(timezone, user.id);
    user.timezone = timezone;
  }
}

router.post("/register", rateLimit, async (req: Request, res: Response) => {
  const username = text(req.body?.username);
  const email = text(req.body?.email).toLowerCase();
  const password = secret(req.body?.password);
  if (!username || username.length > 60)
    return res.status(400).json({ error: "Tell Tako what to call you." });
  if (!EMAIL.test(email) || email.length > 254)
    return res.status(400).json({ error: "That email address doesn't look right." });
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ error: problem });
  if (db.query("SELECT 1 FROM users WHERE email = ?").get(email))
    return res.status(409).json({ error: "That email already has an account." });
  const timezone = isTimeZone(req.body?.timezone) ? req.body.timezone : "UTC";
  db.query("INSERT INTO users (username, email, password_hash, timezone) VALUES (?, ?, ?, ?)").run(
    username,
    email,
    await bcrypt.hash(password, 10),
    timezone,
  );
  res.status(201).json({ message: "Account created" });
});

router.post("/login", rateLimit, async (req: Request, res: Response) => {
  const email = text(req.body?.email).toLowerCase();
  const password = secret(req.body?.password);
  const user = db.query("SELECT * FROM users WHERE email = ?").get(email) as UserRow | null;
  // Accounts created with Google or Apple have no password to compare.
  const matches = await bcrypt.compare(password, user?.password_hash ?? PLACEHOLDER_HASH);
  if (!user?.password_hash || !matches)
    return res.status(401).json({ error: "Wrong email or password." });
  adoptTimeZone(user, req.body?.timezone);
  res.json({ token: signToken(user) });
});

/** Sign in with Apple from the iPhone app. */
router.post("/auth/apple", rateLimit, async (req: Request, res: Response) => {
  const identityToken = secret(req.body?.identityToken);
  if (!identityToken) return res.status(400).json({ error: "Missing Apple identity token." });
  const bundleId = config.apple.bundleId;
  if (!bundleId)
    return res.status(503).json({ error: "Sign in with Apple isn't set up on this server." });
  const nonce = secret(req.body?.nonce);
  if (!nonce) return res.status(400).json({ error: "Missing Apple sign-in nonce." });
  try {
    const identity = await verifyIdentityToken(identityToken, [bundleId], nonce);
    // Apple only shares the name on the very first sign-in.
    const name = [text(req.body?.givenName), text(req.body?.familyName)].filter(Boolean).join(" ");
    const timezone = isTimeZone(req.body?.timezone) ? req.body.timezone : undefined;
    const user = socialAccount("apple", identity.sub, { ...identity, name: name || null, timezone });
    const code = secret(req.body?.authorizationCode);
    if (code) {
      const stored = await refreshTokenFor(code, bundleId);
      if (stored) db.query("UPDATE users SET apple_refresh_token = ? WHERE id = ?").run(stored, user.id);
    }
    res.json({ token: signToken(user) });
  } catch (error) {
    if (error instanceof AccountConflict) return res.status(409).json({ error: error.message });
    console.error("Apple sign-in failed:", error instanceof Error ? error.message : error);
    res.status(401).json({ error: "Apple sign-in didn't work. Please try again." });
  }
});

router.get("/user", requireUser, (req: AuthedRequest, res: Response) => {
  res.json(publicUser(req.user!));
});

/** Changes the profile. Everything is checked first, then saved together. */
router.patch("/user", requireUser, passwordRateLimit, async (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const changes: Partial<Pick<UserRow, "username" | "timezone" | "email">> = {};
  if ("username" in body) {
    const username = text(body.username);
    if (!username || username.length > 60)
      return res.status(400).json({ error: "Tell Tako what to call you." });
    changes.username = username;
  }
  if ("timezone" in body) {
    if (!isTimeZone(body.timezone)) return res.status(400).json({ error: "Unknown time zone." });
    changes.timezone = body.timezone;
  }
  if ("email" in body) {
    const email = text(body.email).toLowerCase();
    if (!EMAIL.test(email) || email.length > 254)
      return res.status(400).json({ error: "That email address doesn't look right." });
    if (email !== user.email) {
      if (user.password_hash && !(await bcrypt.compare(secret(body.password), user.password_hash)))
        return res.status(403).json({ error: "Enter your current password to change your email." });
      const taken = db.query("SELECT id FROM users WHERE email = ?").get(email) as { id: number } | null;
      if (taken && taken.id !== user.id)
        return res.status(409).json({ error: "That email already has an account." });
      changes.email = email;
    }
  }
  db.transaction(() => {
    if (changes.username) db.query("UPDATE users SET username = ? WHERE id = ?").run(changes.username, user.id);
    if (changes.timezone) db.query("UPDATE users SET timezone = ? WHERE id = ?").run(changes.timezone, user.id);
    // A new address is unproven until a provider verifies it.
    if (changes.email)
      db.query("UPDATE users SET email = ?, email_verified = 0 WHERE id = ?").run(changes.email, user.id);
  })();
  const updated = db.query("SELECT * FROM users WHERE id = ?").get(user.id) as UserRow;
  res.json(publicUser(updated));
});

/** Sets or changes the password. Every other session ends; this one gets a new token. */
router.post("/user/password", requireUser, passwordRateLimit, async (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const next = secret(req.body?.password);
  if (user.password_hash && !(await bcrypt.compare(secret(req.body?.current), user.password_hash)))
    return res.status(403).json({ error: "Your current password isn't right." });
  const problem = passwordProblem(next);
  if (problem) return res.status(400).json({ error: problem });
  db.query(
    "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
  ).run(await bcrypt.hash(next, 10), user.id);
  // Ended sessions stop receiving reminders too; this browser subscribes again on its next load.
  db.query("DELETE FROM push_subscriptions WHERE user_id = ?").run(user.id);
  const updated = db.query("SELECT * FROM users WHERE id = ?").get(user.id) as UserRow;
  res.json({ token: signToken(updated) });
});

/** Everything stored about the account, as a JSON download. */
router.get("/user/export", requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const habits = db
    .query(
      `SELECT id, name, emoji, archived_at, schedule_kind, schedule_days, weekly_target, goal,
              unit, reminder_time, pet_name, pet_color, pet_pattern, pet_accessory,
              pet_personality, created_at
       FROM habits WHERE user_id = ? ORDER BY position, id`,
    )
    .all(user.id) as Array<{ id: number }>;
  const checkins = db.query("SELECT day, count, note FROM checkins WHERE habit_id = ? ORDER BY day");
  const friends = db
    .query(
      `SELECT users.username FROM friendships
       JOIN users ON users.id = CASE WHEN friendships.user_a = ? THEN friendships.user_b ELSE friendships.user_a END
       WHERE ? IN (friendships.user_a, friendships.user_b)`,
    )
    .all(user.id, user.id);
  res.setHeader("Content-Disposition", 'attachment; filename="takostreak-export.json"');
  res.json({
    exportedAt: new Date().toISOString(),
    account: publicUser(user),
    habits: habits.map((habit) => ({ ...habit, checkins: checkins.all(habit.id) })),
    friends,
  });
});

/**
 * Deletes the account and everything in it. Password accounts confirm with the
 * password; accounts created with Google or Apple confirm by sending "DELETE".
 */
router.delete("/user", requireUser, passwordRateLimit, async (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  if (user.password_hash) {
    if (!(await bcrypt.compare(secret(req.body?.password), user.password_hash)))
      return res.status(403).json({ error: "Your password isn't right." });
  } else if (req.body?.confirm !== "DELETE") {
    return res.status(400).json({ error: 'Type DELETE to confirm.' });
  }
  await revoke(user.apple_refresh_token);
  db.query("DELETE FROM users WHERE id = ?").run(user.id);
  // Shares left with a single member stop being shared.
  dissolveOrphans();
  res.status(204).end();
});

export default router;
