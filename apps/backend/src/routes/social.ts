import { createHash, randomBytes } from "node:crypto";
import express from "express";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { AccountConflict, socialAccount } from "../accounts";
import { hashNonce, verifyIdentityToken } from "../apple";
import { signToken } from "../auth";
import { config } from "../config";
import type { UserRow } from "../db";
import type { Request, Response } from "express";

/**
 * Web sign-in with Google and Apple.
 *
 * The browser starts here by navigating to /oauth/start/<provider>. That sets
 * a short-lived HttpOnly cookie holding a random secret; the signed `state`
 * carries its hash, and the provider's ID token carries a nonce derived from
 * it. The callback only completes a sign-in for the same browser that began
 * it, so a crafted link or form can't sign someone into another account.
 * Both end on the web app's login page with the session (or an error) in the
 * URL fragment, which is never sent to a server or written to access logs.
 */
const router = express.Router();
const COOKIE = "tako_oauth";
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

const back = () => `${config.frontendUrl}/login`;
const success = (res: Response, user: UserRow) => {
  clearCookie(res);
  res.redirect(303, `${back()}#token=${signToken(user)}`);
};
const failure = (res: Response, reason: string) => {
  clearCookie(res);
  res.redirect(303, `${back()}#error=${reason}`);
};

// SameSite=None so Apple's cross-site form post still carries it; Secure is
// required for that, and browsers accept it on localhost too.
const cookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/oauth; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None`;
const clearCookie = (res: Response) => res.setHeader("Set-Cookie", cookie("", 0));

function readCookie(req: Request) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === COOKIE) return value.join("=");
  }
  return null;
}

/** Starts a flow: a browser secret in a cookie, its hash in the signed state. */
function begin(res: Response, provider: string) {
  const secret = randomBytes(24).toString("base64url");
  res.setHeader("Set-Cookie", cookie(secret, 600));
  const state = jwt.sign({ purpose: provider, binding: sha256(secret) }, config.jwtSecret, {
    expiresIn: "10m",
  });
  return { state, nonce: hashNonce(secret) };
}

/** Checks the callback belongs to this browser; returns the nonce the ID token must carry. */
function finish(req: Request, state: unknown, provider: string) {
  const secret = readCookie(req);
  if (!secret || typeof state !== "string") return null;
  try {
    const payload = jwt.verify(state, config.jwtSecret);
    if (typeof payload !== "object" || payload.purpose !== provider || payload.binding !== sha256(secret))
      return null;
    return hashNonce(secret);
  } catch {
    return null;
  }
}

const google = () =>
  new OAuth2Client(config.google.clientId, config.google.clientSecret, `${config.publicUrl}/oauth`);

router.get("/oauth/start/google", (_req: Request, res: Response) => {
  if (!config.google.clientId || !config.google.clientSecret) return failure(res, "google-unavailable");
  const { state, nonce } = begin(res, "google");
  res.redirect(
    303,
    google().generateAuthUrl({
      access_type: "online",
      scope: ["openid", "email", "profile"],
      prompt: "select_account",
      state,
      nonce,
    }),
  );
});

router.get("/oauth", async (req: Request, res: Response) => {
  const code = req.query.code;
  const nonce = finish(req, req.query.state, "google");
  if (typeof code !== "string" || !nonce) return failure(res, "google");
  try {
    const client = google();
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) throw new Error("ID token not found in response");
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: config.google.clientId,
    });
    const profile = ticket.getPayload();
    if (!profile?.sub || profile.nonce !== nonce) throw new Error("Google profile is missing or replayed");
    success(
      res,
      socialAccount("google", profile.sub, {
        email: profile.email ?? null,
        emailVerified: profile.email_verified === true,
        name: profile.name ?? null,
      }),
    );
  } catch (error) {
    if (error instanceof AccountConflict) return failure(res, "exists");
    console.error("Google sign-in failed:", error instanceof Error ? error.message : error);
    failure(res, "google");
  }
});

router.get("/oauth/start/apple", (_req: Request, res: Response) => {
  if (!config.apple.servicesId) return failure(res, "apple-unavailable");
  const { state, nonce } = begin(res, "apple");
  const url = new URL("https://appleid.apple.com/auth/authorize");
  url.search = new URLSearchParams({
    client_id: config.apple.servicesId,
    redirect_uri: `${config.publicUrl}/oauth/apple`,
    response_type: "code id_token",
    response_mode: "form_post",
    scope: "name email",
    state,
    nonce,
  }).toString();
  res.redirect(303, url.toString());
});

/** Apple posts the identity token back as a form. */
router.post(
  "/oauth/apple",
  express.urlencoded({ extended: false, limit: "20kb" }),
  async (req: Request, res: Response) => {
    const token = req.body?.id_token;
    const nonce = finish(req, req.body?.state, "apple");
    if (typeof token !== "string" || !nonce) return failure(res, "apple");
    try {
      // The token must carry this browser's nonce (Apple echoes what we sent).
      const identity = await verifyIdentityToken(token, [config.apple.servicesId!]);
      const decoded = jwt.decode(token);
      if (typeof decoded !== "object" || decoded?.nonce !== nonce) throw new Error("Nonce mismatch");
      // Apple sends the name only on the first sign-in, as JSON in `user`.
      let name: string | null = null;
      try {
        const user = JSON.parse(String(req.body?.user ?? "null")) as {
          name?: { firstName?: string; lastName?: string };
        } | null;
        name = [user?.name?.firstName, user?.name?.lastName].filter(Boolean).join(" ") || null;
      } catch {
        name = null;
      }
      success(res, socialAccount("apple", identity.sub, { ...identity, name }));
    } catch (error) {
      if (error instanceof AccountConflict) return failure(res, "exists");
      console.error("Apple sign-in failed:", error instanceof Error ? error.message : error);
      failure(res, "apple");
    }
  },
);

export default router;
