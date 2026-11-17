import bcrypt from "bcryptjs";
import express from "express";
import { requireUser, signToken } from "../auth";
import { db } from "../db";
import type { AuthedRequest } from "../auth";
import type { UserRow } from "../db";
import type { Request, Response } from "express";

const router = express.Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Compared against when the email is unknown, so both failures take as long.
const PLACEHOLDER_HASH = bcrypt.hashSync("tako-placeholder", 10);

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

router.post("/register", async (req: Request, res: Response) => {
  const username = text(req.body?.username);
  const email = text(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!username || username.length > 60)
    return res.status(400).json({ error: "Tell Tako what to call you." });
  if (!EMAIL.test(email) || email.length > 254)
    return res.status(400).json({ error: "That email address doesn't look right." });
  if (password.length < 8 || password.length > 72)
    return res
      .status(400)
      .json({ error: "Use a password between 8 and 72 characters." });
  if (db.query("SELECT 1 FROM users WHERE email = ?").get(email))
    return res.status(409).json({ error: "That email already has an account." });

  db.query("INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)").run(
    username,
    email,
    await bcrypt.hash(password, 10),
  );
  res.status(201).json({ message: "Account created" });
});

router.post("/login", async (req: Request, res: Response) => {
  const email = text(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const user = db.query("SELECT * FROM users WHERE email = ?").get(email) as
    | UserRow
    | null;
  // Accounts created with Google have no password to compare.
  const matches = await bcrypt.compare(password, user?.password_hash ?? PLACEHOLDER_HASH);
  if (!user?.password_hash || !matches)
    return res.status(401).json({ error: "Wrong email or password." });
  res.json({ token: signToken({ id: user.id, email: user.email }) });
});

router.get("/user", requireUser, (req: AuthedRequest, res: Response) => {
  const user = db
    .query("SELECT username, email FROM users WHERE id = ?")
    .get(req.user!.id) as Pick<UserRow, "username" | "email"> | null;
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json(user);
});

export default router;
