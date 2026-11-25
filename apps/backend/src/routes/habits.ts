import express from "express";
import { requireUser } from "../auth";
import { db } from "../db";
import { daysBetween, isDay, shiftDay } from "../days";
import { InputError, present, readHabit, scheduleOf, simulateHabit, todayFor } from "../habit-view";
import { isShared, leaveShare } from "../shares";
import type { AuthedRequest } from "../auth";
import type { HabitRow } from "../db";
import type { HabitChanges } from "../habit-view";
import type { NextFunction, Response } from "express";

const router = express.Router();
router.use(requireUser);

export const MAX_HABITS = 50;
/** Check-ins can be fixed for today and the two days before it. */
export const FIX_WINDOW = 2;

const columns = (changes: HabitChanges) => Object.keys(changes) as Array<keyof HabitChanges>;

/** A habit that belongs to the signed-in user, or null. */
export function owned(req: AuthedRequest, id = req.params.id) {
  return db
    .query("SELECT * FROM habits WHERE id = ? AND user_id = ?")
    .get(Number(id), req.user!.id) as HabitRow | null;
}

const span = (value: unknown, fallback: number) => {
  const days = Number(value);
  return Number.isInteger(days) && days >= 1 && days <= 400 ? days : fallback;
};

router.get("/", (req: AuthedRequest, res: Response) => {
  const archived = req.query.archived === "1";
  const habits = db
    .query(
      `SELECT * FROM habits WHERE user_id = ? AND archived_at IS ${archived ? "NOT NULL" : "NULL"}
       ORDER BY position, id`,
    )
    .all(req.user!.id) as Array<HabitRow>;
  const today = todayFor(req.user!);
  const days = span(req.query.days, 7);
  res.json({ today, habits: habits.map((habit) => present(habit, req.user!, { today, days })) });
});

router.post("/", (req: AuthedRequest, res: Response) => {
  const changes = { name: "", ...readHabit(req.body, 1) };
  if (!changes.name) throw new InputError("Give the habit a short name.");
  const { count, last } = db
    .query("SELECT COUNT(*) AS count, COALESCE(MAX(position), -1) AS last FROM habits WHERE user_id = ?")
    .get(req.user!.id) as { count: number; last: number };
  if (count >= MAX_HABITS)
    throw new InputError(`Tako can look after ${MAX_HABITS} habits at most.`);
  const fields = columns(changes);
  const { lastInsertRowid } = db
    .query(
      `INSERT INTO habits (user_id, position, ${fields.join(", ")})
       VALUES (?, ?, ${fields.map(() => "?").join(", ")})`,
    )
    .run(req.user!.id, last + 1, ...fields.map((field) => changes[field] ?? null));
  const habit = db.query("SELECT * FROM habits WHERE id = ?").get(Number(lastInsertRowid)) as HabitRow;
  res.status(201).json(present(habit, req.user!));
});

/** Reorders habits; `ids` lists the user's habits in their new order. */
router.put("/order", (req: AuthedRequest, res: Response) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.every(Number.isInteger))
    throw new InputError("Send the habit ids in order.");
  const update = db.query("UPDATE habits SET position = ? WHERE id = ? AND user_id = ?");
  db.transaction(() => {
    ids.forEach((id: number, index: number) => update.run(index, id, req.user!.id));
  })();
  res.status(204).end();
});

router.get("/:id", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  res.json(present(habit, req.user!, { detail: true, days: span(req.query.days, 371) }));
});

router.patch("/:id", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  const today = todayFor(req.user!);
  const level = present(habit, req.user!, { days: 1, today }).pet.level;
  const changes = readHabit(req.body, level, habit);
  const fields = columns(changes);
  const before = scheduleOf(habit);
  const after = scheduleOf({ ...habit, ...changes });
  const rescheduled =
    before.kind !== after.kind ||
    (after.kind === "weekdays" && before.days !== after.days) ||
    (after.kind === "weekly" && before.target !== after.target);
  // A new schedule applies from today; the days before keep the old one.
  if (rescheduled)
    db.query(
      `INSERT OR IGNORE INTO schedule_history (habit_id, until, schedule_kind, schedule_days, weekly_target)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(habit.id, shiftDay(today, -1), habit.schedule_kind, habit.schedule_days, habit.weekly_target);
  if (fields.length)
    db.query(`UPDATE habits SET ${fields.map((field) => `${field} = ?`).join(", ")} WHERE id = ?`).run(
      ...fields.map((field) => changes[field] ?? null),
      habit.id,
    );
  if (typeof req.body?.archived === "boolean") {
    // An archived habit leaves its share, like one that is deleted.
    if (req.body.archived) leaveShare(habit.id);
    db.query("UPDATE habits SET archived_at = ? WHERE id = ?").run(
      req.body.archived ? new Date().toISOString() : null,
      habit.id,
    );
  }
  res.json(present(owned(req)!, req.user!));
});

router.delete("/:id", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  leaveShare(habit.id);
  db.query("DELETE FROM habits WHERE id = ?").run(habit.id);
  res.status(204).end();
});

/** Today and the two days before it can be checked in, corrected, or cleared. */
function checkinDay(req: AuthedRequest) {
  const day = req.params.day;
  const today = todayFor(req.user!);
  if (!isDay(day)) throw new InputError("Days look like 2026-11-24.");
  const age = daysBetween(day, today);
  if (age < 0 || age > FIX_WINDOW)
    throw new InputError("You can check in for today and fix the two days before it.");
  return day;
}

/**
 * Sets a day's progress. `count` defaults to the goal, so a plain PUT marks
 * the day done; `note` is optional and kept up to 280 characters.
 */
router.put("/:id/checkins/:day", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  const day = checkinDay(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const existing = db
    .query("SELECT count, goal, note FROM checkins WHERE habit_id = ? AND day = ?")
    .get(habit.id, day) as { count: number; goal: number; note: string } | null;
  // A note alone keeps the day's progress; a plain PUT marks the day done.
  let count = habit.goal;
  let goal = habit.goal;
  if ("count" in body) {
    if (!Number.isInteger(body.count) || (body.count as number) < 0 || (body.count as number) > 10_000)
      throw new InputError("The count must be a whole number from 0 to 10000.");
    count = body.count as number;
  } else if ("note" in body) {
    count = existing?.count ?? 0;
    goal = existing?.goal ?? habit.goal;
  }
  let note = existing?.note ?? "";
  if ("note" in body) {
    if (typeof body.note !== "string" || body.note.length > 280)
      throw new InputError("Notes can have up to 280 characters.");
    note = body.note.trim();
  }
  if (count === 0 && !note) {
    db.query("DELETE FROM checkins WHERE habit_id = ? AND day = ?").run(habit.id, day);
  } else {
    db.query(
      `INSERT INTO checkins (habit_id, day, count, goal, note) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (habit_id, day) DO UPDATE SET count = excluded.count, goal = excluded.goal, note = excluded.note`,
    ).run(habit.id, day, count, goal, note);
  }
  res.json(present(habit, req.user!));
});

router.delete("/:id/checkins/:day", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  const day = checkinDay(req);
  db.query("DELETE FROM checkins WHERE habit_id = ? AND day = ?").run(habit.id, day);
  res.json(present(habit, req.user!));
});

/** Invites a friend to keep this streak together. Each habit is shared with one friend. */
router.post("/:id/share", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  if (habit.archived_at) return res.status(400).json({ error: "Restore the habit before sharing it." });
  const friendId = Number(req.body?.friendId);
  const [a, b] = [req.user!.id, friendId].sort((x, y) => x - y);
  if (!db.query("SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?").get(a!, b!))
    return res.status(404).json({ error: "You can only share with friends." });
  if (isShared(habit))
    return res.status(409).json({ error: "This streak is already shared. Each habit can be kept with one friend." });
  db.query(
    "INSERT OR IGNORE INTO share_requests (habit_id, from_user, to_user) VALUES (?, ?, ?)",
  ).run(habit.id, req.user!.id, friendId);
  res.status(202).json({ message: "Invitation sent" });
});

/** Stops sharing this habit; the habit and its own streak stay. */
router.delete("/:id/share", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  leaveShare(habit.id);
  res.json(present(owned(req)!, req.user!));
});

router.use((error: unknown, _req: AuthedRequest, res: Response, next: NextFunction) => {
  if (error instanceof InputError) return res.status(400).json({ error: error.message });
  next(error);
});

export { simulateHabit };
export default router;
