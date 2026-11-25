import webpush from "web-push";
import { config } from "./config";
import { db } from "./db";
import { localDay, localTime } from "./days";
import { simulateHabit } from "./habit-view";
import type { HabitRow } from "./db";

export const pushReady = () => Boolean(config.push.publicKey && config.push.privateKey);

if (pushReady())
  webpush.setVapidDetails(config.push.subject, config.push.publicKey!, config.push.privateKey!);

interface Due {
  habit: HabitRow;
  timezone: string;
  day: string;
}

/** Minutes after the reminder time it may still go out, to cover a missed tick or a DST gap. */
export const CATCH_UP_MINUTES = 90;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * Habits whose reminder time has come in their owner's time zone (within the
 * catch-up window), that are due today, not yet done, and not already
 * reminded today.
 */
export function dueReminders(now: Date): Array<Due> {
  const rows = db
    .query(
      `SELECT habits.*, users.timezone AS owner_timezone FROM habits
       JOIN users ON users.id = habits.user_id
       WHERE habits.reminder_time IS NOT NULL AND habits.archived_at IS NULL
         AND EXISTS (SELECT 1 FROM push_subscriptions WHERE push_subscriptions.user_id = users.id)`,
    )
    .all() as Array<HabitRow & { owner_timezone: string }>;
  const due: Array<Due> = [];
  for (const row of rows) {
    const late = minutes(localTime(now, row.owner_timezone)) - minutes(row.reminder_time!);
    if (late < 0 || late >= CATCH_UP_MINUTES) continue;
    const day = localDay(now, row.owner_timezone);
    if (db.query("SELECT 1 FROM reminders_sent WHERE habit_id = ? AND day = ?").get(row.id, day))
      continue;
    const sim = simulateHabit(row, row.owner_timezone, day);
    if (sim.doneToday || !sim.scheduledToday) continue;
    due.push({ habit: row, timezone: row.owner_timezone, day });
  }
  return due;
}

export type Sender = (
  subscription: webpush.PushSubscription,
  payload: string,
) => Promise<unknown>;

const lines = {
  cheerful: (name: string) => `${name} is waiting for you!`,
  calm: (name: string) => `Whenever you're ready: ${name}.`,
  cheeky: (name: string) => `Psst. ${name}. Your streak is watching.`,
  sleepy: (name: string) => `*yawn* …${name}, before bed?`,
} as Record<string, (name: string) => string>;

const SEND_TIMEOUT = 10_000;
const PARALLEL = 16;

/** Sends due reminders to every device the owner subscribed. Returns how many were sent. */
export async function sendReminders(
  now: Date,
  send: Sender = (subscription, payload) =>
    webpush.sendNotification(subscription, payload, { timeout: SEND_TIMEOUT, TTL: 3600 }),
) {
  const jobs: Array<() => Promise<boolean>> = [];
  for (const { habit, day } of dueReminders(now)) {
    db.query("INSERT OR IGNORE INTO reminders_sent (habit_id, day) VALUES (?, ?)").run(habit.id, day);
    const subscriptions = db
      .query("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?")
      .all(habit.user_id) as Array<{ endpoint: string; p256dh: string; auth: string }>;
    const payload = JSON.stringify({
      title: `${habit.emoji} ${habit.pet_name}`,
      body: (lines[habit.pet_personality] ?? lines.cheerful!)(habit.name),
      url: "/app",
      tag: `habit-${habit.id}`,
    });
    for (const subscription of subscriptions)
      jobs.push(async () => {
        try {
          await send(
            { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
            payload,
          );
          return true;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          // The browser unsubscribed; forget the endpoint.
          if (status === 404 || status === 410)
            db.query("DELETE FROM push_subscriptions WHERE endpoint = ?").run(subscription.endpoint);
          else console.error("Reminder failed:", error instanceof Error ? error.message : error);
          return false;
        }
      });
  }
  // A few at a time, so one slow push service can't hold up everyone else's reminders.
  let sent = 0;
  for (let index = 0; index < jobs.length; index += PARALLEL) {
    const results = await Promise.all(jobs.slice(index, index + PARALLEL).map((job) => job()));
    sent += results.filter(Boolean).length;
  }
  db.query("DELETE FROM reminders_sent WHERE day < date('now', '-3 days')").run();
  return sent;
}

/** Checks for due reminders at the start of every minute. */
export function startReminders() {
  if (!pushReady()) {
    console.warn("VAPID keys are not set: web reminders are off.");
    return;
  }
  const tick = () => {
    sendReminders(new Date()).catch((error) => console.error("Reminder loop:", error));
    setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
  };
  setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
}
