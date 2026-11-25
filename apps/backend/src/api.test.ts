import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Server } from "node:http";

const { app } = await import("./app");
const { db } = await import("./db");
const { localDay, shiftDay } = await import("./days");
const { sendReminders } = await import("./push");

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

const today = localDay(new Date(), "UTC");
type Json = any;
const call = async (method: string, path: string, body?: unknown, token?: string) => {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: (await response.json().catch(() => null)) as Json };
};
let accounts = 0;
const account = async (name = "Niv") => {
  const email = `user${++accounts}@example.com`;
  await call("POST", "/api/register", { username: name, email, password: "correct horse", timezone: "UTC" });
  const { data } = await call("POST", "/api/login", { email, password: "correct horse" });
  return { token: data.token as string, email };
};

describe("accounts", () => {
  test("registration validates input and rejects duplicates", async () => {
    const bad = { username: "Niv", email: "niv@example.com", password: "short" };
    expect((await call("POST", "/api/register", bad)).status).toBe(400);
    expect((await call("POST", "/api/register", { ...bad, email: "nope" })).status).toBe(400);
    const good = { ...bad, password: "correct horse" };
    expect((await call("POST", "/api/register", good)).status).toBe(201);
    expect((await call("POST", "/api/register", { ...good, email: "NIV@example.com" })).status).toBe(409);
  });

  test("wrong credentials are indistinguishable, and sessions are required", async () => {
    const { email, token } = await account();
    const wrong = await call("POST", "/api/login", { email, password: "nope nope" });
    const unknown = await call("POST", "/api/login", { email: "ghost@example.com", password: "nope nope" });
    expect(wrong.status).toBe(401);
    expect(unknown).toEqual(wrong);
    expect((await call("GET", "/api/user")).status).toBe(401);
    expect((await call("GET", "/api/user", undefined, "forged.token.value")).status).toBe(401);
    expect((await call("GET", "/api/user", undefined, token)).data).toMatchObject({
      username: "Niv",
      email,
      timezone: "UTC",
      hasPassword: true,
      providers: { google: false, apple: false },
    });
  });

  test("profile and time zone can be changed; email changes need the password", async () => {
    const { token } = await account();
    expect((await call("PATCH", "/api/user", { timezone: "Nowhere/Land" }, token)).status).toBe(400);
    const changed = await call("PATCH", "/api/user", { username: "Nivaldo", timezone: "America/Manaus" }, token);
    expect(changed.data).toMatchObject({ username: "Nivaldo", timezone: "America/Manaus" });
    expect((await call("PATCH", "/api/user", { email: "new@example.com" }, token)).status).toBe(403);
    const moved = await call("PATCH", "/api/user", { email: "new@example.com", password: "correct horse" }, token);
    expect(moved.data.email).toBe("new@example.com");
  });

  test("changing the password ends other sessions", async () => {
    const { token } = await account();
    expect((await call("POST", "/api/user/password", { current: "wrong", password: "brand new pass" }, token)).status).toBe(403);
    const changed = await call("POST", "/api/user/password", { current: "correct horse", password: "brand new pass" }, token);
    expect(changed.status).toBe(200);
    expect((await call("GET", "/api/user", undefined, token)).status).toBe(401);
    expect((await call("GET", "/api/user", undefined, changed.data.token)).status).toBe(200);
  });

  test("export includes habits and check-ins; deletion needs the password and removes everything", async () => {
    const { token } = await account();
    const { data: habit } = await call("POST", "/api/habits", { name: "Stretch" }, token);
    await call("PUT", `/api/habits/${habit.id}/checkins/${today}`, { note: "felt good" }, token);
    const noted = (await call("GET", `/api/habits/${habit.id}`, undefined, token)).data;
    expect(noted.today).toMatchObject({ count: 0, done: false, note: "felt good" });
    const exported = await call("GET", "/api/user/export", undefined, token);
    expect(exported.data.habits[0].checkins[0]).toMatchObject({ day: today, note: "felt good" });
    expect((await call("DELETE", "/api/user", { password: "wrong" }, token)).status).toBe(403);
    expect((await call("DELETE", "/api/user", { password: "correct horse" }, token)).status).toBe(204);
    expect((await call("GET", "/api/user", undefined, token)).status).toBe(401);
    expect(db.query("SELECT 1 FROM habits WHERE id = ?").get(habit.id)).toBeNull();
  });

  test("Google and Apple report when they are not configured", async () => {
    for (const provider of ["google", "apple"]) {
      const response = await fetch(`${base}/oauth/start/${provider}`, { redirect: "manual" });
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toEndWith(`/login#error=${provider}-unavailable`);
    }
    expect((await call("POST", "/api/auth/apple", { identityToken: "x" })).status).toBe(503);
  });

  test("a sign-in only completes in the browser that started it", async () => {
    const { config } = await import("./config");
    config.google.clientId = "client";
    config.google.clientSecret = "secret";
    try {
      const start = await fetch(`${base}/oauth/start/google`, { redirect: "manual" });
      const location = new URL(start.headers.get("location")!);
      expect(location.hostname).toBe("accounts.google.com");
      const state = location.searchParams.get("state")!;
      expect(location.searchParams.get("nonce")).toMatch(/^[0-9a-f]{64}$/);
      const cookie = start.headers.get("set-cookie")!;
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=None");
      // Same state, but a browser without the cookie (an attacker's link): refused.
      const forged = await fetch(`${base}/oauth?code=abc&state=${encodeURIComponent(state)}`, { redirect: "manual" });
      expect(forged.headers.get("location")).toEndWith("/login#error=google");
      // The cookie of another sign-in doesn't match this state either.
      const other = await fetch(`${base}/oauth/start/google`, { redirect: "manual" });
      const otherCookie = other.headers.get("set-cookie")!.split(";")[0]!;
      const mixed = await fetch(`${base}/oauth?code=abc&state=${encodeURIComponent(state)}`, {
        redirect: "manual",
        headers: { Cookie: otherCookie },
      });
      expect(mixed.headers.get("location")).toEndWith("/login#error=google");
      const apple = await fetch(`${base}/oauth/apple`, {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ id_token: "x", state }),
      });
      expect(apple.headers.get("location")).toEndWith("/login#error=apple");
    } finally {
      config.google.clientId = undefined;
      config.google.clientSecret = undefined;
    }
  });

  test("callbacks without a valid state go back to the login page", async () => {
    const response = await fetch(`${base}/oauth?code=abc&state=forged`, { redirect: "manual" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toEndWith("/login#error=google");
  });

  test("a rejected profile change saves nothing", async () => {
    const { token } = await account();
    const other = await account();
    const refused = await call("PATCH", "/api/user", { username: "Renamed", timezone: "Asia/Tokyo", email: other.email, password: "correct horse" }, token);
    expect(refused.status).toBe(409);
    expect((await call("GET", "/api/user", undefined, token)).data).toMatchObject({ username: "Niv", timezone: "UTC" });
  });
});

describe("habits", () => {
  test("are created with a schedule, goal and Tako, and validated", async () => {
    const { token } = await account();
    expect((await call("POST", "/api/habits", { name: " " }, token)).status).toBe(400);
    expect(
      (await call("POST", "/api/habits", { name: "Gym", schedule: { kind: "weekdays", days: [] } }, token)).status,
    ).toBe(400);
    const { status, data } = await call(
      "POST",
      "/api/habits",
      {
        name: "Drink water",
        emoji: "💧",
        goal: 8,
        unit: "glasses",
        reminderTime: "09:00",
        schedule: { kind: "weekdays", days: [1, 2, 3, 4, 5] },
        pet: { name: "Splash", color: "sky", personality: "cheeky" },
      },
      token,
    );
    expect(status).toBe(201);
    expect(data).toMatchObject({
      name: "Drink water",
      emoji: "💧",
      goal: 8,
      unit: "glasses",
      reminderTime: "09:00",
      schedule: { kind: "weekdays", days: [1, 2, 3, 4, 5] },
      pet: { name: "Splash", color: "sky", personality: "cheeky", accessory: "none", level: 1, stage: "hatchling" },
      streak: 0,
      streakUnit: "day",
    });
    expect(data.days).toHaveLength(7);
  });

  test("locked Tako looks are refused until the level is reached", async () => {
    const { token } = await account();
    const { data } = await call("POST", "/api/habits", { name: "Read" }, token);
    const locked = await call("PATCH", `/api/habits/${data.id}`, { pet: { accessory: "crown" } }, token);
    expect(locked.status).toBe(400);
    expect(locked.data.error).toContain("level 9");
    expect((await call("PATCH", `/api/habits/${data.id}`, { pet: { pattern: "freckles" } }, token)).data.pet.pattern).toBe(
      "freckles",
    );
  });

  test("check-ins count toward a goal, keep notes, and can fix the last two days only", async () => {
    const { token } = await account();
    const { data: habit } = await call("POST", "/api/habits", { name: "Water", goal: 8 }, token);
    const partial = await call("PUT", `/api/habits/${habit.id}/checkins/${today}`, { count: 3 }, token);
    expect(partial.data.today).toMatchObject({ count: 3, done: false });
    const noted = await call("PUT", `/api/habits/${habit.id}/checkins/${today}`, { note: "halfway" }, token);
    expect(noted.data.today).toMatchObject({ count: 3, note: "halfway" });
    const full = await call("PUT", `/api/habits/${habit.id}/checkins/${today}`, undefined, token);
    expect(full.data.today).toMatchObject({ count: 8, done: true, note: "halfway" });
    expect(full.data.streak).toBe(1);

    const yesterday = shiftDay(today, -1);
    const fixed = await call("PUT", `/api/habits/${habit.id}/checkins/${yesterday}`, undefined, token);
    expect(fixed.data.streak).toBe(2);
    expect(
      (await call("PUT", `/api/habits/${habit.id}/checkins/${shiftDay(today, -3)}`, undefined, token)).status,
    ).toBe(400);
    expect((await call("PUT", `/api/habits/${habit.id}/checkins/${shiftDay(today, 1)}`, undefined, token)).status).toBe(400);
    const cleared = await call("DELETE", `/api/habits/${habit.id}/checkins/${today}`, undefined, token);
    expect(cleared.data.today).toMatchObject({ count: 0, done: false, note: "" });
    expect(cleared.data.streak).toBe(1);
  });

  test("raising the goal keeps the days already done", async () => {
    const { token } = await account();
    const { data: habit } = await call("POST", "/api/habits", { name: "Pages" }, token);
    await call("PUT", `/api/habits/${habit.id}/checkins/${shiftDay(today, -2)}`, undefined, token);
    await call("PUT", `/api/habits/${habit.id}/checkins/${shiftDay(today, -1)}`, undefined, token);
    const raised = (await call("PATCH", `/api/habits/${habit.id}`, { goal: 20 }, token)).data;
    expect(raised.streak).toBe(2);
    expect(raised.total).toBe(2);
    expect(raised.days.slice(-3, -1).map((day: Json) => day.status)).toEqual(["done", "done"]);
    const yesterday = shiftDay(today, -1);
    const noted = await call("PUT", `/api/habits/${habit.id}/checkins/${yesterday}`, { note: "First chapter" }, token);
    expect(noted.data.streak).toBe(2);
    expect(noted.data.days.at(-2)).toMatchObject({ day: yesterday, count: 1, status: "done" });
    const detail = await call("GET", `/api/habits/${habit.id}`, undefined, token);
    expect(detail.data.notes).toContainEqual({ day: yesterday, count: 1, note: "First chapter" });
    const today_ = await call("PUT", `/api/habits/${habit.id}/checkins/${today}`, { count: 5 }, token);
    expect(today_.data.today).toMatchObject({ count: 5, done: false });
  });

  test("a look the Tako already wears survives a drop in level", async () => {
    const { token } = await account();
    const { data: habit } = await call("POST", "/api/habits", { name: "Walk" }, token);
    for (const offset of [-2, -1, 0]) await call("PUT", `/api/habits/${habit.id}/checkins/${shiftDay(today, offset)}`, undefined, token);
    expect((await call("PATCH", `/api/habits/${habit.id}`, { pet: { accessory: "bow" } }, token)).data.pet.accessory).toBe("bow");
    await call("DELETE", `/api/habits/${habit.id}/checkins/${today}`, undefined, token);
    const renamed = await call("PATCH", `/api/habits/${habit.id}`, { name: "Long walk", pet: { accessory: "bow", pattern: "plain" } }, token);
    expect(renamed.status).toBe(200);
    expect(renamed.data.pet).toMatchObject({ level: 1, accessory: "bow" });
  });

  test("detail includes a year of days, stats and notes", async () => {
    const { token } = await account();
    const { data: habit } = await call("POST", "/api/habits", { name: "Journal" }, token);
    await call("PUT", `/api/habits/${habit.id}/checkins/${today}`, { count: 1, note: "first entry" }, token);
    const { data } = await call("GET", `/api/habits/${habit.id}`, undefined, token);
    expect(data.days).toHaveLength(371);
    expect(data.notes).toEqual([{ day: today, note: "first entry", count: 1 }]);
    expect(data.stats.weeks).toHaveLength(12);
  });

  test("can be reordered, archived, restored and deleted", async () => {
    const { token } = await account();
    const first = (await call("POST", "/api/habits", { name: "One" }, token)).data;
    const second = (await call("POST", "/api/habits", { name: "Two" }, token)).data;
    expect((await call("PUT", "/api/habits/order", { ids: [second.id, first.id] }, token)).status).toBe(204);
    let list = (await call("GET", "/api/habits", undefined, token)).data.habits;
    expect(list.map((habit: Json) => habit.name)).toEqual(["Two", "One"]);
    await call("PATCH", `/api/habits/${first.id}`, { archived: true }, token);
    list = (await call("GET", "/api/habits", undefined, token)).data.habits;
    expect(list.map((habit: Json) => habit.name)).toEqual(["Two"]);
    const archived = (await call("GET", "/api/habits?archived=1", undefined, token)).data.habits;
    expect(archived[0]).toMatchObject({ name: "One", archived: true });
    await call("PATCH", `/api/habits/${first.id}`, { archived: false }, token);
    expect((await call("DELETE", `/api/habits/${first.id}`, undefined, token)).status).toBe(204);
  });

  test("one account cannot read or change another's habits", async () => {
    const owner = await account();
    const other = await account();
    const { data } = await call("POST", "/api/habits", { name: "Private" }, owner.token);
    expect((await call("GET", "/api/habits", undefined, other.token)).data.habits).toEqual([]);
    expect((await call("GET", `/api/habits/${data.id}`, undefined, other.token)).status).toBe(404);
    expect((await call("PUT", `/api/habits/${data.id}/checkins/${today}`, undefined, other.token)).status).toBe(404);
    expect((await call("PATCH", `/api/habits/${data.id}`, { name: "Mine" }, other.token)).status).toBe(404);
    await call("PUT", "/api/habits/order", { ids: [data.id] }, other.token);
    expect(db.query("SELECT user_id FROM habits WHERE id = ?").get(data.id)).toMatchObject({ user_id: expect.any(Number) });
  });
});

describe("friends and shared streaks", () => {
  test("invite, share a habit, keep the streak together, and unfriend", async () => {
    const ana = await account("Ana");
    const bia = await account("Bia");
    const invite = await call("POST", "/api/friends/invites", undefined, ana.token);
    expect(invite.data.url).toContain(`/invite/${invite.data.token}`);
    expect((await call("GET", `/api/friends/invites/${invite.data.token}`, undefined, bia.token)).data.from.username).toBe("Ana");
    expect((await call("POST", `/api/friends/invites/${invite.data.token}/accept`, undefined, ana.token)).status).toBe(400);
    const accepted = await call("POST", `/api/friends/invites/${invite.data.token}/accept`, undefined, bia.token);
    expect(accepted.data.friend.username).toBe("Ana");
    const anaFriends = (await call("GET", "/api/friends", undefined, ana.token)).data.friends;
    expect(anaFriends.map((friend: Json) => friend.username)).toEqual(["Bia"]);
    const biaId = anaFriends[0].id;

    const { data: habit } = await call("POST", "/api/habits", { name: "Run", emoji: "🏃" }, ana.token);
    expect((await call("POST", `/api/habits/${habit.id}/share`, { friendId: 99999 }, ana.token)).status).toBe(404);
    expect((await call("POST", `/api/habits/${habit.id}/share`, { friendId: biaId }, ana.token)).status).toBe(202);
    const requests = (await call("GET", "/api/friends", undefined, bia.token)).data.requests;
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ from: { username: "Ana" }, habit: { name: "Run", emoji: "🏃" } });
    const joined = await call("POST", `/api/friends/requests/${requests[0].id}/accept`, undefined, bia.token);
    expect(joined.status).toBe(201);
    expect(joined.data.share.members[0].username).toBe("Ana");

    await call("PUT", `/api/habits/${habit.id}/checkins/${today}`, undefined, ana.token);
    let shared = (await call("GET", `/api/habits/${habit.id}`, undefined, ana.token)).data.share;
    expect(shared).toMatchObject({ streak: 0, doneToday: false, members: [{ username: "Bia", doneToday: false }] });
    await call("PUT", `/api/habits/${joined.data.id}/checkins/${today}`, undefined, bia.token);
    shared = (await call("GET", `/api/habits/${habit.id}`, undefined, ana.token)).data.share;
    expect(shared).toMatchObject({ streak: 1, doneToday: true, members: [{ doneToday: true }] });

    expect((await call("DELETE", `/api/friends/${biaId}`, undefined, ana.token)).status).toBe(204);
    expect((await call("GET", `/api/habits/${habit.id}`, undefined, ana.token)).data.share).toBeNull();
    expect((await call("GET", "/api/friends", undefined, bia.token)).data.friends).toEqual([]);
  });

  test("a habit is shared with one friend; archiving or deleting it ends the share", async () => {
    const ana = await account("Ana");
    const bia = await account("Bia");
    const caio = await account("Caio");
    const befriend = async (from: string, to: string) => {
      const invite = (await call("POST", "/api/friends/invites", undefined, from)).data;
      await call("POST", `/api/friends/invites/${invite.token}/accept`, undefined, to);
    };
    await befriend(ana.token, bia.token);
    await befriend(bia.token, caio.token);
    const friendId = async (token: string, name: string) =>
      (await call("GET", "/api/friends", undefined, token)).data.friends.find((f: Json) => f.username === name).id;
    const { data: habit } = await call("POST", "/api/habits", { name: "Swim" }, ana.token);
    // Two pending invitations for the same habit: only the first accepted one counts.
    await befriend(ana.token, caio.token);
    await call("POST", `/api/habits/${habit.id}/share`, { friendId: await friendId(ana.token, "Bia") }, ana.token);
    await call("POST", `/api/habits/${habit.id}/share`, { friendId: await friendId(ana.token, "Caio") }, ana.token);
    const biaRequest = (await call("GET", "/api/friends", undefined, bia.token)).data.requests[0];
    const biaHabit = (await call("POST", `/api/friends/requests/${biaRequest.id}/accept`, undefined, bia.token)).data;
    expect((await call("GET", "/api/friends", undefined, caio.token)).data.requests).toEqual([]);
    // Bia can't pull Caio into Ana's streak.
    const chained = await call("POST", `/api/habits/${biaHabit.id}/share`, { friendId: await friendId(bia.token, "Caio") }, bia.token);
    expect(chained.status).toBe(409);
    // Archiving ends the share for both.
    await call("PATCH", `/api/habits/${habit.id}`, { archived: true }, ana.token);
    expect((await call("GET", `/api/habits/${biaHabit.id}`, undefined, bia.token)).data.share).toBeNull();
    await call("PATCH", `/api/habits/${habit.id}`, { archived: false }, ana.token);
    expect((await call("GET", `/api/habits/${habit.id}`, undefined, ana.token)).data.share).toBeNull();
    expect(db.query("SELECT share_id FROM habits WHERE id IN (?, ?)").all(habit.id, biaHabit.id)).toEqual([
      { share_id: null },
      { share_id: null },
    ]);
  });

  test("accepting a share respects the habit limit", async () => {
    const ana = await account("Ana");
    const bia = await account("Bia");
    const invite = (await call("POST", "/api/friends/invites", undefined, ana.token)).data;
    await call("POST", `/api/friends/invites/${invite.token}/accept`, undefined, bia.token);
    for (let i = 0; i < 50; i++) await call("POST", "/api/habits", { name: `H${i}` }, bia.token);
    const { data: habit } = await call("POST", "/api/habits", { name: "Run" }, ana.token);
    const biaId = (await call("GET", "/api/friends", undefined, ana.token)).data.friends[0].id;
    await call("POST", `/api/habits/${habit.id}/share`, { friendId: biaId }, ana.token);
    const request = (await call("GET", "/api/friends", undefined, bia.token)).data.requests[0];
    expect((await call("POST", `/api/friends/requests/${request.id}/accept`, undefined, bia.token)).status).toBe(400);
  });

  test("expired or unknown invites are refused", async () => {
    const { token } = await account();
    expect((await call("POST", "/api/friends/invites/nope/accept", undefined, token)).status).toBe(404);
  });
});

describe("reminders", () => {
  const minutesAgo = (minutes: number) => {
    const time = new Date(Date.now() - minutes * 60_000);
    return `${String(time.getUTCHours()).padStart(2, "0")}:${String(time.getUTCMinutes()).padStart(2, "0")}`;
  };

  test("catch up within 90 minutes, so a missed tick or a DST gap doesn't lose them", async () => {
    const { token } = await account();
    await call("POST", "/api/push/subscriptions", { endpoint: "https://web.push.apple.com/x1", keys: { p256dh: "k", auth: "a" } }, token);
    const late = (await call("POST", "/api/habits", { name: "Late", reminderTime: minutesAgo(30) }, token)).data;
    const old = (await call("POST", "/api/habits", { name: "Old", reminderTime: minutesAgo(120) }, token)).data;
    const { dueReminders } = await import("./push");
    const due = dueReminders(new Date()).map((item) => item.habit.id);
    if (minutesAgo(30) < minutesAgo(0)) expect(due).toContain(late.id);
    expect(due).not.toContain(old.id);
  });

  test("a password change ends push subscriptions, and devices are capped", async () => {
    const { token } = await account();
    for (let i = 0; i < 12; i++)
      await call("POST", "/api/push/subscriptions", { endpoint: `https://fcm.googleapis.com/fcm/send/cap-${i}`, keys: { p256dh: "k", auth: "a" } }, token);
    const userId = (await call("GET", "/api/user", undefined, token)).data.id;
    const count = () => (db.query("SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?").get(userId) as { n: number }).n;
    expect(count()).toBe(10);
    await call("POST", "/api/user/password", { current: "correct horse", password: "another password" }, token);
    expect(count()).toBe(0);
  });

  test("go to subscribed devices once, at the habit's time, while it is still due", async () => {
    db.query("DELETE FROM push_subscriptions").run();
    const { token } = await account();
    const now = new Date();
    const time = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
    const { data: habit } = await call("POST", "/api/habits", { name: "Floss", reminderTime: time }, token);
    expect((await call("POST", "/api/push/subscriptions", { endpoint: "http://insecure" }, token)).status).toBe(400);
    expect(
      (await call("POST", "/api/push/subscriptions", { endpoint: "https://127.0.0.1:9/admin", keys: { p256dh: "k", auth: "a" } }, token)).status,
    ).toBe(400);
    const subscription = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "key", auth: "secret" } };
    expect((await call("POST", "/api/push/subscriptions", subscription, token)).status).toBe(201);

    const sent: Array<string> = [];
    const send = async (_target: unknown, payload: string) => {
      sent.push(payload);
    };
    expect(await sendReminders(now, send)).toBe(1);
    expect(JSON.parse(sent[0]!)).toMatchObject({ title: "🐙 Tako", url: "/app" });
    expect(await sendReminders(now, send)).toBe(0);

    db.query("DELETE FROM reminders_sent").run();
    await call("PUT", `/api/habits/${habit.id}/checkins/${today}`, undefined, token);
    expect(await sendReminders(now, send)).toBe(0);

    db.query("DELETE FROM checkins").run();
    db.query("DELETE FROM reminders_sent").run();
    const gone = async () => {
      throw Object.assign(new Error("Gone"), { statusCode: 410 });
    };
    await sendReminders(now, gone);
    expect(db.query("SELECT 1 FROM push_subscriptions WHERE endpoint = ?").get(subscription.endpoint)).toBeNull();
  });
});

test("malformed JSON is a client error, not a crash", async () => {
  const response = await fetch(base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{nope",
  });
  expect(response.status).toBe(400);
});
