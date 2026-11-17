import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Server } from "node:http";

process.env.DATABASE_PATH = ":memory:";
process.env.JWT_SECRET = "test-secret";
delete process.env.CLIENT_ID;
const { app } = await import("./app");

let server: Server;
let base = "";
beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterAll(() => server.close());

const today = new Date().toISOString().slice(0, 10);
const call = async (method: string, path: string, body?: unknown, token?: string) => {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: (await response.json().catch(() => null)) as any };
};
const account = async (email: string) => {
  await call("POST", "/api/register", { username: "Niv", email, password: "correct horse" });
  return (await call("POST", "/api/login", { email, password: "correct horse" })).data
    .token as string;
};

test("registration validates input and rejects duplicates", async () => {
  const bad = { username: "Niv", email: "niv@example.com", password: "short" };
  expect((await call("POST", "/api/register", bad)).status).toBe(400);
  expect((await call("POST", "/api/register", { ...bad, email: "nope" })).status).toBe(400);
  const good = { ...bad, password: "correct horse" };
  expect((await call("POST", "/api/register", good)).status).toBe(201);
  expect(
    (await call("POST", "/api/register", { ...good, email: "NIV@example.com" })).status,
  ).toBe(409);
});

test("login issues a session and wrong credentials are indistinguishable", async () => {
  const token = await account("login@example.com");
  expect(typeof token).toBe("string");
  const wrong = await call("POST", "/api/login", { email: "login@example.com", password: "x" });
  const unknown = await call("POST", "/api/login", { email: "ghost@example.com", password: "x" });
  expect(wrong.status).toBe(401);
  expect(unknown).toEqual(wrong);
  const me = await call("GET", "/api/user", undefined, token);
  expect(me.data).toEqual({ username: "Niv", email: "login@example.com" });
});

test("protected routes reject missing and forged sessions", async () => {
  expect((await call("GET", "/api/user")).status).toBe(401);
  expect((await call("GET", "/api/habits", undefined, "not.a.token")).status).toBe(401);
});

test("habits can be created, checked in, unchecked, and deleted", async () => {
  const token = await account("habits@example.com");
  expect((await call("POST", "/api/habits", { name: "  " }, token)).status).toBe(400);
  const created = await call("POST", "/api/habits", { name: "Read ten pages" }, token);
  expect(created.status).toBe(201);
  expect(created.data).toMatchObject({ name: "Read ten pages", streak: 0, doneToday: false });
  const id = created.data.id;

  const checked = await call("PUT", `/api/habits/${id}/checkins/${today}`, undefined, token);
  expect(checked.data).toMatchObject({ streak: 1, doneToday: true });
  // Checking in twice does not double count.
  await call("PUT", `/api/habits/${id}/checkins/${today}`, undefined, token);
  const list = await call("GET", `/api/habits?today=${today}`, undefined, token);
  expect(list.data.habits).toHaveLength(1);
  expect(list.data.habits[0].streak).toBe(1);
  expect(list.data.habits[0].week.at(-1)).toBe(true);

  const cleared = await call("DELETE", `/api/habits/${id}/checkins/${today}`, undefined, token);
  expect(cleared.data).toMatchObject({ streak: 0, doneToday: false });
  expect(
    (await call("PUT", `/api/habits/${id}/checkins/2020-01-01`, undefined, token)).status,
  ).toBe(400);
  expect((await call("DELETE", `/api/habits/${id}`, undefined, token)).status).toBe(204);
  expect((await call("GET", "/api/habits", undefined, token)).data.habits).toEqual([]);
});

test("one account cannot read or change another account's habits", async () => {
  const owner = await account("owner@example.com");
  const other = await account("other@example.com");
  const { data } = await call("POST", "/api/habits", { name: "Private" }, owner);
  expect((await call("GET", "/api/habits", undefined, other)).data.habits).toEqual([]);
  expect(
    (await call("PUT", `/api/habits/${data.id}/checkins/${today}`, undefined, other)).status,
  ).toBe(404);
  expect((await call("DELETE", `/api/habits/${data.id}`, undefined, other)).status).toBe(404);
});

test("Google sign-in reports when it is not configured", async () => {
  expect((await call("POST", "/request")).status).toBe(503);
});

test("malformed JSON is a client error, not a crash", async () => {
  const response = await fetch(base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{nope",
  });
  expect(response.status).toBe(400);
});
