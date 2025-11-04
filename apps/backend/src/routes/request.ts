import express, { Router } from "express";
import { OAuth2Client } from "google-auth-library";
import type { NextFunction, Request, Response } from "express";

const router = express.Router();
router.post("/", (req: Request, res: Response, next: NextFunction) => {
  res.header("Access-Control-Allow-Origin", "http://localhost:3000");
  res.header("Referrer-Policy", "no-referrer-when-downgrade");

  const redirectUrl = "http://127.0.0.1:8000/oauth";
  const oauth = new OAuth2Client(
    process.env.CLIENT_ID,
    process.env.CLIENT_SECRET,
    redirectUrl,
  );

  const authorizeUrl = oauth.generateAuthUrl({
    access_type: "offline",
    scope: "https://www.googleapis.com/auth/userinfo.profile openid email",
    prompt: "consent",
  });

  res.json({ url: authorizeUrl });
});


export default router;
