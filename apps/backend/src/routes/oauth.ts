import express, { Router } from "express";
import { Database } from "bun:sqlite";
import { OAuth2Client } from "google-auth-library";
import type { NextFunction, Request, Response } from "express";

const router = express.Router();
const db = new Database("./db/tako.sqlite");

router.get("/", async (req: Request, res: Response, next: NextFunction) => {
  // Start a high-resolution timer to measure the total time spent in this handler
  const startTime = process.hrtime();
  console.log("OAuth callback received. Starting processing...");

  const code = req.query.code;

  if (typeof code !== "string") {
    return res.status(400).send("Invalid authorization code");
  }

  try {
    const redirectUrl = "http://127.0.0.1:8000/oauth";
    const oauth = new OAuth2Client(
      process.env.CLIENT_ID,
      process.env.CLIENT_SECRET,
      redirectUrl,
    );
    const { tokens } = await oauth.getToken(code);

    oauth.setCredentials(tokens);

    if (!tokens.id_token) {
      throw new Error("ID token not found in response");
    }

    const ticket = await oauth.verifyIdToken({
      idToken: tokens.id_token,
      audience: process.env.CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (payload) {
    console.log("Here is payload:", payload)
      const googleId = payload.sub;
      const userEmail = payload.email;
      const userName = payload.name;
      let user = db
        .query("SELECT * FROM users WHERE google_id = ?")
        .get(googleId)
      if (!user && googleId && userEmail && userName) {
        let email = db
          .query("SELECT * FROM users WHERE email = ?")
          .get(userEmail);
        if (!email) {
          db.query(
            "INSERT INTO users (google_id, email, username VALUES (?, ?, ?)",
          ).run(googleId, userEmail, userName);
          email = db
            .query("SELECT * FROM useres WHERE email = ?")
            .get(userEmail);
          user = db
            .query("SELECT * FROM users WHERE google_id = ?")
            .get(googleId);
        } else {
          db.query("UPDATE users SET google_id = ?").run(googleId);
          user = db
            .query("SELECT * FROM users WHERE google_id = ?")
            .get(googleId);
        }
      }
    }
    res.redirect("http://localhost:3000/page");
  } catch (err) {
    console.error("Error with Google sign-in:", err);
    res.status(500).send("Authentication failed");
  }
});

export default router;
