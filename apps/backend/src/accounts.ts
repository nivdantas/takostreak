import { db } from "./db";
import type { UserRow } from "./db";

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The provider's own id keeps placeholder addresses unique. */
const placeholderEmail = (provider: string, id: string) =>
  `${provider}-${id.replace(/[^a-z0-9]/gi, "")}@users.takostreak.invalid`;

/** An account already uses this email, and nothing proves its owner controls it. */
export class AccountConflict extends Error {
  constructor() {
    super("An account with this email already exists. Sign in with your password instead.");
  }
}

/**
 * Finds the account for a sign-in provider's profile, or creates one. It
 * links to an existing account by email only when both sides verified that
 * email: otherwise someone could register a victim's address with a password
 * first and be handed the victim's sign-ins later.
 */
export function socialAccount(
  provider: "google" | "apple",
  providerId: string,
  profile: { email: string | null; emailVerified: boolean; name: string | null; timezone?: string },
) {
  const column = provider === "google" ? "google_id" : "apple_id";
  const linked = db.query(`SELECT * FROM users WHERE ${column} = ?`).get(providerId) as UserRow | null;
  if (linked) return linked;
  const email = profile.email && profile.emailVerified ? profile.email.toLowerCase() : null;
  const existing = email
    ? (db.query("SELECT * FROM users WHERE email = ?").get(email) as UserRow | null)
    : null;
  if (existing) {
    if (!existing.email_verified) throw new AccountConflict();
    db.query(`UPDATE users SET ${column} = ? WHERE id = ?`).run(providerId, existing.id);
  } else {
    // Apple may hide the address; such accounts get a placeholder they can change later.
    const address = email ?? placeholderEmail(provider, providerId);
    const name = profile.name?.trim() || email?.split("@")[0] || "Friend";
    db.query(`INSERT INTO users (username, email, email_verified, ${column}, timezone) VALUES (?, ?, ?, ?, ?)`).run(
      name.slice(0, 60),
      address,
      email ? 1 : 0,
      providerId,
      profile.timezone ?? "UTC",
    );
  }
  return db.query(`SELECT * FROM users WHERE ${column} = ?`).get(providerId) as UserRow;
}

export const isPlaceholderEmail = (email: string) => email.endsWith("@users.takostreak.invalid");

export function publicUser(user: UserRow) {
  return {
    id: user.id,
    username: user.username,
    email: isPlaceholderEmail(user.email) ? null : user.email,
    timezone: user.timezone,
    hasPassword: Boolean(user.password_hash),
    providers: { google: Boolean(user.google_id), apple: Boolean(user.apple_id) },
  };
}
