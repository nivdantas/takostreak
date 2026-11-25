import { afterAll, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";

const { verifyIdentityToken } = await import("./apple");
const { socialAccount } = await import("./accounts");

// Stand in for Apple: a key pair whose public half is served as Apple's JWKS.
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256", use: "sig" };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
  String(input) === "https://appleid.apple.com/auth/keys"
    ? new Response(JSON.stringify({ keys: [jwk] }))
    : realFetch(input, init)) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const token = (claims: Record<string, unknown>, options: jwt.SignOptions = {}) =>
  jwt.sign({ sub: "001234.abc.5678", email: "Niv@Example.com", email_verified: "true", ...claims }, privateKey, {
    algorithm: "RS256",
    keyid: "test-key",
    issuer: "https://appleid.apple.com",
    audience: "app.takostreak.ios",
    expiresIn: "5m",
    ...options,
  });

test("a genuine Apple identity token is accepted", async () => {
  expect(await verifyIdentityToken(token({}), ["app.takostreak.ios"])).toEqual({
    sub: "001234.abc.5678",
    email: "niv@example.com",
    emailVerified: true,
  });
});

test("tokens for another app, from another issuer, or forged are refused", async () => {
  await expect(verifyIdentityToken(token({}), ["someone.else"])).rejects.toThrow();
  await expect(verifyIdentityToken(token({}, { issuer: "https://evil.example" }), ["app.takostreak.ios"])).rejects.toThrow();
  const forged = jwt.sign({ sub: "x" }, generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey, {
    algorithm: "RS256",
    keyid: "test-key",
    issuer: "https://appleid.apple.com",
    audience: "app.takostreak.ios",
  });
  await expect(verifyIdentityToken(forged, ["app.takostreak.ios"])).rejects.toThrow();
});

test("Apple accounts link only into accounts whose email was verified", () => {
  const { db } = require("./db") as typeof import("./db");
  const { AccountConflict } = require("./accounts") as typeof import("./accounts");
  // Created through Google with a verified address: safe to link.
  const google = socialAccount("google", "g-verified", { email: "both@example.com", emailVerified: true, name: "Niv" });
  const linked = socialAccount("apple", "apple-1", { email: "both@example.com", emailVerified: true, name: null });
  expect(linked.id).toBe(google.id);
  expect(socialAccount("apple", "apple-1", { email: null, emailVerified: false, name: null }).id).toBe(google.id);

  // Registered with a password: nobody proved they own the address, so no takeover.
  db.query("INSERT INTO users (username, email, password_hash) VALUES ('Squatter', 'victim@example.com', 'x')").run();
  expect(() => socialAccount("apple", "apple-victim", { email: "victim@example.com", emailVerified: true, name: "V" })).toThrow(
    AccountConflict,
  );

  const hidden = socialAccount("apple", "apple.2", { email: null, emailVerified: false, name: "Ana" });
  expect(hidden).toMatchObject({ username: "Ana", email: "apple-apple2@users.takostreak.invalid" });
  // An unverified address never takes over an existing account.
  const unverified = socialAccount("google", "g-1", { email: "both@example.com", emailVerified: false, name: "X" });
  expect(unverified.id).not.toBe(google.id);
});

test("a nonce binds an Apple token to one sign-in", async () => {
  const { hashNonce } = await import("./apple");
  const bound = token({ nonce: hashNonce("raw-secret") });
  expect((await verifyIdentityToken(bound, ["app.takostreak.ios"], "raw-secret")).sub).toBe("001234.abc.5678");
  await expect(verifyIdentityToken(bound, ["app.takostreak.ios"], "other-secret")).rejects.toThrow();
});
