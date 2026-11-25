import { mkdirSync } from "node:fs";
import path from "node:path";
import { Database } from "bun:sqlite";
import { config } from "./config";

if (config.databasePath !== ":memory:")
  mkdirSync(path.dirname(config.databasePath), { recursive: true });

export const db = new Database(config.databasePath);
db.run("PRAGMA journal_mode = WAL");
db.run("PRAGMA foreign_keys = ON");

/**
 * Ordered schema changes. `PRAGMA user_version` records how many have run,
 * so an existing database upgrades in place and a fresh clone needs no setup.
 */
const migrations: Array<string> = [
  // 1: accounts, habits, and daily check-ins.
  `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT,
    google_id TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS checkins (
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    PRIMARY KEY (habit_id, day)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS habits_user ON habits(user_id);
  `,
  // 2: schedules, goals, notes, each habit's Tako, Apple sign-in, time zones,
  // friends and shared streaks, and web push reminders.
  `
  ALTER TABLE users ADD COLUMN apple_id TEXT;
  ALTER TABLE users ADD COLUMN apple_refresh_token TEXT;
  ALTER TABLE users ADD COLUMN timezone TEXT NOT NULL DEFAULT 'UTC';
  ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX users_apple ON users(apple_id);

  CREATE TABLE shares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  ALTER TABLE habits ADD COLUMN emoji TEXT NOT NULL DEFAULT '🐙';
  ALTER TABLE habits ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE habits ADD COLUMN archived_at TEXT;
  ALTER TABLE habits ADD COLUMN schedule_kind TEXT NOT NULL DEFAULT 'daily';
  ALTER TABLE habits ADD COLUMN schedule_days INTEGER NOT NULL DEFAULT 127;
  ALTER TABLE habits ADD COLUMN weekly_target INTEGER NOT NULL DEFAULT 3;
  ALTER TABLE habits ADD COLUMN goal INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE habits ADD COLUMN unit TEXT NOT NULL DEFAULT '';
  ALTER TABLE habits ADD COLUMN reminder_time TEXT;
  ALTER TABLE habits ADD COLUMN pet_name TEXT NOT NULL DEFAULT 'Tako';
  ALTER TABLE habits ADD COLUMN pet_color TEXT NOT NULL DEFAULT 'peach';
  ALTER TABLE habits ADD COLUMN pet_pattern TEXT NOT NULL DEFAULT 'plain';
  ALTER TABLE habits ADD COLUMN pet_accessory TEXT NOT NULL DEFAULT 'none';
  ALTER TABLE habits ADD COLUMN pet_personality TEXT NOT NULL DEFAULT 'cheerful';
  ALTER TABLE habits ADD COLUMN share_id INTEGER REFERENCES shares(id) ON DELETE SET NULL;
  CREATE INDEX habits_share ON habits(share_id);

  ALTER TABLE checkins ADD COLUMN count INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE checkins ADD COLUMN note TEXT NOT NULL DEFAULT '';

  CREATE TABLE friendships (
    user_a INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_b INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_a, user_b),
    CHECK (user_a < user_b)
  ) WITHOUT ROWID;
  CREATE INDEX friendships_b ON friendships(user_b);

  CREATE TABLE invites (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  ) WITHOUT ROWID;

  CREATE TABLE share_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    from_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (habit_id, to_user)
  );
  CREATE INDEX share_requests_to ON share_requests(to_user);

  CREATE TABLE push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  ) WITHOUT ROWID;
  CREATE INDEX push_user ON push_subscriptions(user_id);

  CREATE TABLE reminders_sent (
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    PRIMARY KEY (habit_id, day)
  ) WITHOUT ROWID;
  `,
  // 3: each check-in keeps the goal it was logged under, schedules keep their
  // history, and accounts record whether their email address was verified.
  `
  ALTER TABLE checkins ADD COLUMN goal INTEGER NOT NULL DEFAULT 1;
  UPDATE checkins SET goal = (SELECT goal FROM habits WHERE habits.id = checkins.habit_id);

  CREATE TABLE schedule_history (
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    until TEXT NOT NULL,
    schedule_kind TEXT NOT NULL,
    schedule_days INTEGER NOT NULL,
    weekly_target INTEGER NOT NULL,
    PRIMARY KEY (habit_id, until)
  ) WITHOUT ROWID;

  ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
  UPDATE users SET email_verified = 1
   WHERE password_hash IS NULL AND email NOT LIKE '%@users.takostreak.invalid';
  `,
];

const { user_version: applied } = db.query("PRAGMA user_version").get() as {
  user_version: number;
};
db.transaction(() => {
  migrations.slice(applied).forEach((sql, index) => {
    db.run(sql);
    db.run(`PRAGMA user_version = ${applied + index + 1}`);
  });
})();

export interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string | null;
  google_id: string | null;
  apple_id: string | null;
  apple_refresh_token: string | null;
  timezone: string;
  token_version: number;
  email_verified: number;
  created_at: string;
}

export interface HabitRow {
  id: number;
  user_id: number;
  name: string;
  emoji: string;
  position: number;
  archived_at: string | null;
  schedule_kind: "daily" | "weekdays" | "weekly";
  schedule_days: number;
  weekly_target: number;
  goal: number;
  unit: string;
  reminder_time: string | null;
  pet_name: string;
  pet_color: string;
  pet_pattern: string;
  pet_accessory: string;
  pet_personality: string;
  share_id: number | null;
  created_at: string;
}

export interface CheckinRow {
  habit_id: number;
  day: string;
  count: number;
  /** The habit's goal when this day was logged. */
  goal: number;
  note: string;
}
