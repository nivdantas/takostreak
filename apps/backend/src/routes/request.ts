import express from "express";
import { OAuth2Client } from "google-auth-library";
import { config } from "../config";
import type { Request, Response } from "express";

const router = express.Router();

export const googleClient = () =>
  new OAuth2Client(
    config.googleClientId,
    config.googleClientSecret,
    `${config.publicUrl}/oauth`,
  );

/** Returns the Google consent screen address for the web app to open. */
router.post("/", (_req: Request, res: Response) => {
  if (!config.googleClientId || !config.googleClientSecret)
    return res.status(503).json({ error: "Google sign-in isn't set up on this server." });
  res.json({
    url: googleClient().generateAuthUrl({
      access_type: "online",
      scope: ["openid", "email", "profile"],
      prompt: "select_account",
    }),
  });
});

export default router;
