import express from "express";
import { requireUser } from "../auth";
import { db } from "../db";
import { isDay, isNear, streakLength, week } from "../streak";
import type { AuthedRequest } from "../auth";
import type { Response } from "express";

const router = express.Router();
router.use(requireUser);

const MAX_HABITS = 30;
interface HabitRow {
  id: number;
  name: string;
}

function describe(habit: HabitRow, today: string) {
  const days = (
    db.query("SELECT day FROM checkins WHERE habit_id = ?").all(habit.id) as Array<{
      day: string;
    }>
  ).map((row) => row.day);
  return {
    id: habit.id,
    name: habit.name,
    streak: streakLength(days, today),
    week: week(days, today),
    doneToday: days.includes(today),
  };
}

/** A habit that belongs to the signed-in user, or undefined. */
function owned(req: AuthedRequest) {
  return db
    .query("SELECT id, name FROM habits WHERE id = ? AND user_id = ?")
    .get(Number(req.params.id), req.user!.id) as HabitRow | null;
}

const today = (req: AuthedRequest) =>
  isDay(req.query.today) && isNear(req.query.today)
    ? req.query.today
    : new Date().toISOString().slice(0, 10);

router.get("/", (req: AuthedRequest, res: Response) => {
  const habits = db
    .query("SELECT id, name FROM habits WHERE user_id = ? ORDER BY id")
    .all(req.user!.id) as Array<HabitRow>;
  const day = today(req);
  res.json({ today: day, habits: habits.map((habit) => describe(habit, day)) });
});

router.post("/", (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name || name.length > 80)
    return res.status(400).json({ error: "Give the habit a short name." });
  const { count } = db
    .query("SELECT COUNT(*) AS count FROM habits WHERE user_id = ?")
    .get(req.user!.id) as { count: number };
  if (count >= MAX_HABITS)
    return res.status(400).json({ error: `Tako can hold ${MAX_HABITS} habits at most.` });
  const { lastInsertRowid } = db
    .query("INSERT INTO habits (user_id, name) VALUES (?, ?)")
    .run(req.user!.id, name);
  res.status(201).json(describe({ id: Number(lastInsertRowid), name }, today(req)));
});

router.delete("/:id", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  db.query("DELETE FROM habits WHERE id = ?").run(habit.id);
  res.status(204).end();
});

// Checking in is idempotent: PUT marks a day, DELETE clears it.
router.put("/:id/checkins/:day", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  const day = req.params.day;
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  if (!isDay(day) || !isNear(day))
    return res.status(400).json({ error: "Check-ins are for today." });
  db.query("INSERT OR IGNORE INTO checkins (habit_id, day) VALUES (?, ?)").run(
    habit.id,
    day,
  );
  res.json(describe(habit, day));
});

router.delete("/:id/checkins/:day", (req: AuthedRequest, res: Response) => {
  const habit = owned(req);
  const day = req.params.day;
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  if (!isDay(day) || !isNear(day))
    return res.status(400).json({ error: "Check-ins are for today." });
  db.query("DELETE FROM checkins WHERE habit_id = ? AND day = ?").run(habit.id, day);
  res.json(describe(habit, day));
});

export default router;
