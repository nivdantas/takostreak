import express from "express";
import { signToken } from "../auth";
import { config } from "../config";
import { db } from "../db";
import { googleClient } from "./request";
import type { UserRow } from "../db";
import type { Request, Response } from "express";

const router = express.Router();

/** Finds the account for a Google profile, linking or creating it as needed. */
function accountFor(googleId: string, email: string, name: string) {
  const linked = db.query("SELECT * FROM users WHERE google_id = ?").get(googleId) as
    | UserRow
    | null;
  if (linked) return linked;
  const existing = db.query("SELECT * FROM users WHERE email = ?").get(email) as
    | UserRow
    | null;
  if (existing)
    db.query("UPDATE users SET google_id = ? WHERE id = ?").run(googleId, existing.id);
  else
    db.query("INSERT INTO users (google_id, email, username) VALUES (?, ?, ?)").run(
      googleId,
      email,
      name,
    );
  return db.query("SELECT * FROM users WHERE google_id = ?").get(googleId) as UserRow;
}

/** Google returns here with a code; the web app receives a session in the URL fragment. */
router.get("/", async (req: Request, res: Response) => {
  const back = `${config.frontendUrl}/login`;
  const code = req.query.code;
  if (typeof code !== "string") return res.redirect(`${back}#error=google`);
  try {
    const client = googleClient();
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) throw new Error("ID token not found in response");
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: config.googleClientId,
    });
    const profile = ticket.getPayload();
    // Only a verified address may link to an existing password account.
    if (!profile?.sub || !profile.email || !profile.email_verified)
      throw new Error("Google profile is missing a verified email");
    const user = accountFor(
      profile.sub,
      profile.email.toLowerCase(),
      profile.name || profile.email.split("@")[0]!,
    );
    // A fragment is never sent to a server or written to access logs.
    res.redirect(`${back}#token=${signToken({ id: user.id, email: user.email })}`);
  } catch (error) {
    console.error("Google sign-in failed:", error instanceof Error ? error.message : error);
    res.redirect(`${back}#error=google`);
  }
});

export default router;
