import { createHash, createPublicKey } from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "./config";
import type { JsonWebKey } from "node:crypto";

const ISSUER = "https://appleid.apple.com";
interface Jwk extends JsonWebKey {
  kid: string;
}
let keys: { fetched: number; list: Array<Jwk> } | null = null;

async function appleKey(kid: string) {
  const fresh = keys && Date.now() - keys.fetched < 3_600_000;
  if (!fresh || !keys!.list.some((key) => key.kid === kid)) {
    const response = await fetch(`${ISSUER}/auth/keys`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("Apple's signing keys are unavailable");
    keys = { fetched: Date.now(), list: ((await response.json()) as { keys: Array<Jwk> }).keys };
  }
  const key = keys!.list.find((candidate) => candidate.kid === kid);
  if (!key) throw new Error("Unknown Apple signing key");
  return createPublicKey({ key, format: "jwk" });
}

export interface AppleIdentity {
  sub: string;
  email: string | null;
  emailVerified: boolean;
}

export const hashNonce = (raw: string) => createHash("sha256").update(raw).digest("hex");

/**
 * Verifies an identity token from Sign in with Apple against Apple's published
 * keys. With `rawNonce`, the token must carry its SHA-256, so a token taken
 * from one sign-in can't be replayed into another.
 */
export async function verifyIdentityToken(token: string, audiences: Array<string>, rawNonce?: string) {
  if (!audiences.length) throw new Error("Sign in with Apple isn't set up on this server.");
  const decoded = jwt.decode(token, { complete: true });
  if (!decoded || typeof decoded.header.kid !== "string") throw new Error("Malformed token");
  const payload = jwt.verify(token, await appleKey(decoded.header.kid), {
    algorithms: ["RS256"],
    issuer: ISSUER,
    audience: audiences as [string, ...Array<string>],
  });
  if (typeof payload !== "object" || typeof payload.sub !== "string")
    throw new Error("Malformed token");
  if (rawNonce !== undefined && payload.nonce !== hashNonce(rawNonce)) throw new Error("Nonce mismatch");
  return {
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email.toLowerCase() : null,
    emailVerified: payload.email_verified === true || payload.email_verified === "true",
  } satisfies AppleIdentity;
}

const canRevoke = () =>
  Boolean(config.apple.teamId && config.apple.keyId && config.apple.privateKey);

/** The client secret Apple's REST API expects: a short-lived ES256 token. */
function clientSecret(clientId: string) {
  return jwt.sign({}, config.apple.privateKey!, {
    algorithm: "ES256",
    keyid: config.apple.keyId!,
    issuer: config.apple.teamId!,
    audience: ISSUER,
    subject: clientId,
    expiresIn: "5m",
  });
}

async function appleForm(path: string, fields: Record<string, string>) {
  const response = await fetch(`${ISSUER}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Apple returned ${response.status}`);
  return response.text();
}

/**
 * Exchanges an authorization code for a refresh token, kept only so the
 * account's Apple tokens can be revoked when it is deleted. Null when no key
 * is configured or the exchange fails.
 */
export async function refreshTokenFor(code: string, clientId: string) {
  if (!canRevoke()) return null;
  try {
    const body = await appleForm("/auth/token", {
      client_id: clientId,
      client_secret: clientSecret(clientId),
      code,
      grant_type: "authorization_code",
    });
    const token = (JSON.parse(body) as { refresh_token?: string }).refresh_token;
    return typeof token === "string" ? `${clientId} ${token}` : null;
  } catch (error) {
    console.error("Apple code exchange failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Revokes a stored refresh token (`"<clientId> <token>"`), as Apple asks on account deletion. */
export async function revoke(stored: string | null) {
  if (!stored || !canRevoke()) return;
  const [clientId, token] = stored.split(" ");
  if (!clientId || !token) return;
  try {
    await appleForm("/auth/revoke", {
      client_id: clientId,
      client_secret: clientSecret(clientId),
      token,
      token_type_hint: "refresh_token",
    });
  } catch (error) {
    console.error("Apple token revocation failed:", error instanceof Error ? error.message : error);
  }
}
