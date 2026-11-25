import { db } from "./db";
import { daysBetween, fromSqlTime, localDay, mondayOf, shiftDay } from "./days";
import { isScheduled, scheduleAt, simulate, unitOf } from "./streak";
import {
  COLORS,
  accessoryLevel,
  growth,
  isColor,
  isPersonality,
  milestones,
  patternLevel,
} from "./tako";
import type { CheckinRow, HabitRow, UserRow } from "./db";
import type { Entry, Schedule, Simulation, Timeline } from "./streak";

export const todayFor = (user: Pick<UserRow, "timezone">, now = new Date()) =>
  localDay(now, user.timezone);

export function scheduleOf(row: Pick<HabitRow, "schedule_kind" | "schedule_days" | "weekly_target">): Schedule {
  return { kind: row.schedule_kind, days: row.schedule_days, target: row.weekly_target };
}

/** The habit's current schedule and the ones it had before. */
export function timelineOf(row: HabitRow): Timeline {
  const history = db
    .query("SELECT until, schedule_kind, schedule_days, weekly_target FROM schedule_history WHERE habit_id = ?")
    .all(row.id) as Array<{ until: string } & Pick<HabitRow, "schedule_kind" | "schedule_days" | "weekly_target">>;
  return {
    current: scheduleOf(row),
    history: history.map((entry) => ({ until: entry.until, schedule: scheduleOf(entry) })),
  };
}

const daysFromMask = (mask: number) => [0, 1, 2, 3, 4, 5, 6].filter((day) => mask & (1 << day));

function entriesOf(habitId: number) {
  const rows = db
    .query("SELECT day, count, goal FROM checkins WHERE habit_id = ?")
    .all(habitId) as Array<Pick<CheckinRow, "day" | "count" | "goal">>;
  return new Map<string, Entry>(rows.map((row) => [row.day, { count: row.count, goal: row.goal }]));
}

/** A habit starts on the day it was created, or its earliest check-in if that is earlier. */
function startOf(createdAt: string, entries: Map<string, Entry>, timeZone: string) {
  let start = localDay(fromSqlTime(createdAt), timeZone);
  for (const day of entries.keys()) if (day < start) start = day;
  return start;
}

export function simulateHabit(row: HabitRow, timeZone: string, today: string) {
  const entries = entriesOf(row.id);
  return simulate(timelineOf(row), row.goal, entries, startOf(row.created_at, entries, timeZone), today);
}

interface MemberRow extends HabitRow {
  username: string;
  timezone: string;
}

/**
 * A shared streak between two friends. Every member sees the same streak: it
 * follows the schedule of the habit that started the share, a day counts once
 * both are done (a week, once both reach the target), and a day only counts
 * as missed once it has ended for everyone, whatever their time zones.
 */
function shareOf(row: HabitRow, viewer: UserRow, viewerToday: string) {
  if (!row.share_id) return null;
  const members = db
    .query(
      `SELECT habits.*, users.username, users.timezone FROM habits
       JOIN users ON users.id = habits.user_id
       WHERE habits.share_id = ? AND habits.archived_at IS NULL ORDER BY habits.id`,
    )
    .all(row.share_id) as Array<MemberRow>;
  const others = members.filter((member) => member.user_id !== viewer.id);
  if (!others.length) return null;
  const share = db.query("SELECT created_at FROM shares WHERE id = ?").get(row.share_id) as {
    created_at: string;
  };
  const now = new Date();
  const histories = members.map((member) => {
    const entries = entriesOf(member.id);
    const today = localDay(now, member.timezone);
    const done = (day: string) => {
      const entry = entries.get(day);
      return (entry?.count ?? 0) >= (day === today ? member.goal : (entry?.goal ?? member.goal));
    };
    return { member, entries, today, done };
  });
  const timeline = timelineOf(members[0]!);
  // The shared "today" is the earliest member's day, so nobody's day is judged early.
  const sharedToday = histories.reduce((min, entry) => (entry.today < min ? entry.today : min), viewerToday);
  const start = localDay(fromSqlTime(share.created_at), viewer.timezone);
  const together = new Map<string, number>();
  for (let day = start; day <= viewerToday; day = shiftDay(day, 1)) {
    if (unitOf(scheduleAt(timeline, day)) === "day") {
      if (histories.every((entry) => entry.done(day))) together.set(day, 1);
    } else if (day === mondayOf(day)) {
      // A shared week counts once each member reached the target, on any days.
      const target = scheduleAt(timeline, shiftDay(day, 6)).target;
      const week = Array.from({ length: 7 }, (_, offset) => shiftDay(day, offset));
      if (histories.every((entry) => week.filter(entry.done).length >= target))
        week.slice(0, target).forEach((value) => together.set(value, 1));
    }
  }
  const shared = simulate(timeline, 1, together, start, sharedToday);
  return {
    id: row.share_id,
    streak: shared.streak,
    best: shared.best,
    unit: shared.unit,
    doneToday: histories.every((entry) => entry.done(entry.today)),
    members: histories
      .filter(({ member }) => member.user_id !== viewer.id)
      .map(({ member, entries, today, done }) => {
        let total = 0;
        for (const day of entries.keys()) if (done(day)) total += 1;
        return {
          userId: member.user_id,
          username: member.username,
          doneToday: done(today),
          pet: petOf(member, total),
        };
      }),
  };
}

function petOf(row: HabitRow, total: number) {
  return {
    name: row.pet_name,
    color: row.pet_color,
    pattern: row.pet_pattern,
    accessory: row.pet_accessory,
    personality: row.pet_personality,
    ...growth(total),
  };
}

export interface PresentOptions {
  /** How many days of history to include, ending today. */
  days?: number;
  detail?: boolean;
  today?: string;
}

/** The habit as both apps see it. */
export function present(row: HabitRow, viewer: UserRow, options: PresentOptions = {}) {
  const today = options.today ?? todayFor(viewer);
  const sim = simulateHabit(row, viewer.timezone, today);
  const span = options.days ?? 7;
  const history = sim.days.slice(-span);
  // Pad the start so every request returns exactly `span` days.
  const padding = Array.from({ length: span - history.length }, (_, index) => ({
    day: shiftDay(today, index - span + 1),
    status: "off" as const,
    count: 0,
  }));
  const todayRow = db
    .query("SELECT note FROM checkins WHERE habit_id = ? AND day = ?")
    .get(row.id, today) as { note: string } | null;
  const view = {
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    position: row.position,
    archived: row.archived_at !== null,
    schedule: {
      kind: row.schedule_kind,
      days: daysFromMask(row.schedule_days),
      target: row.weekly_target,
    },
    goal: row.goal,
    unit: row.unit,
    reminderTime: row.reminder_time,
    pet: petOf(row, sim.total),
    streak: sim.streak,
    best: sim.best,
    streakUnit: sim.unit,
    freezes: sim.freezes,
    total: sim.total,
    today: {
      day: today,
      scheduled: sim.scheduledToday,
      count: sim.countToday,
      done: sim.doneToday,
      note: todayRow?.note ?? "",
    },
    week: sim.week,
    days: [...padding, ...history],
    milestones: milestones(sim.unit, sim.best),
    share: shareOf(row, viewer, today),
  };
  if (!options.detail) return view;
  return { ...view, stats: statsOf(sim, row, today), notes: notesOf(row.id) };
}

function statsOf(sim: Simulation, row: HabitRow, today: string) {
  // The 30 days before today; today is still in progress.
  const recent = sim.days.filter((state) => {
    const age = daysBetween(state.day, today);
    return age >= 1 && age <= 30;
  });
  let completion: number | null = null;
  if (row.schedule_kind === "weekly") {
    const expected = (row.weekly_target * recent.length) / 7;
    const done = recent.filter((state) => state.status === "done").length;
    completion = expected >= 1 ? Math.min(1, done / expected) : null;
  } else {
    const timeline = timelineOf(row);
    const due = recent.filter(
      (state) => state.status === "done" || isScheduled(scheduleAt(timeline, state.day), state.day),
    );
    const done = due.filter((state) => state.status === "done").length;
    completion = due.length ? Math.min(1, done / due.length) : null;
  }
  // Completed days in each of the last twelve weeks, oldest first.
  const thisWeek = mondayOf(today);
  const weeks = Array.from({ length: 12 }, (_, index) => {
    const start = shiftDay(thisWeek, (index - 11) * 7);
    const end = shiftDay(start, 6);
    const done = sim.days.filter(
      (state) => state.day >= start && state.day <= end && state.status === "done",
    ).length;
    return { start, done };
  });
  return { completion30: completion, weeks };
}

function notesOf(habitId: number) {
  return db
    .query(
      "SELECT day, note, count FROM checkins WHERE habit_id = ? AND note != '' ORDER BY day DESC LIMIT 30",
    )
    .all(habitId) as Array<{ day: string; note: string; count: number }>;
}

/* ---------- Input ---------- */

export class InputError extends Error {}

const text = (value: unknown, field: string, max: number, min = 0) => {
  if (typeof value !== "string") throw new InputError(`${field} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max)
    throw new InputError(
      min ? `${field} needs 1 to ${max} characters.` : `${field} can have up to ${max} characters.`,
    );
  return trimmed;
};
const integer = (value: unknown, field: string, min: number, max: number) => {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max)
    throw new InputError(`${field} must be a whole number from ${min} to ${max}.`);
  return value as number;
};

export type HabitChanges = Partial<
  Pick<
    HabitRow,
    | "name"
    | "emoji"
    | "schedule_kind"
    | "schedule_days"
    | "weekly_target"
    | "goal"
    | "unit"
    | "reminder_time"
    | "pet_name"
    | "pet_color"
    | "pet_pattern"
    | "pet_accessory"
    | "pet_personality"
  >
>;

/**
 * Reads the editable fields of a habit from a request body. Only fields that
 * are present are returned; `level` decides which Tako looks are unlocked.
 */
export function readHabit(body: unknown, level: number, current?: HabitRow): HabitChanges {
  if (typeof body !== "object" || !body) throw new InputError("Send the habit as JSON.");
  const input = body as Record<string, unknown>;
  const changes: HabitChanges = {};
  if ("name" in input) changes.name = text(input.name, "The name", 60, 1);
  if ("emoji" in input) changes.emoji = text(input.emoji, "The emoji", 16, 1);
  if ("schedule" in input) {
    const schedule = input.schedule as Record<string, unknown> | null;
    if (typeof schedule !== "object" || !schedule) throw new InputError("Choose a schedule.");
    if (!["daily", "weekdays", "weekly"].includes(schedule.kind as string))
      throw new InputError("The schedule is daily, on weekdays, or a number of times a week.");
    changes.schedule_kind = schedule.kind as HabitRow["schedule_kind"];
    if (schedule.kind === "weekdays") {
      const days = schedule.days;
      if (!Array.isArray(days) || !days.length || !days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6))
        throw new InputError("Pick at least one day of the week.");
      changes.schedule_days = days.reduce((mask: number, day: number) => mask | (1 << day), 0);
    }
    if (schedule.kind === "weekly")
      changes.weekly_target = integer(schedule.target, "Times a week", 1, 7);
  }
  if ("goal" in input) changes.goal = integer(input.goal, "The goal", 1, 1000);
  if ("unit" in input) changes.unit = text(input.unit, "The unit", 20);
  if ("reminderTime" in input) {
    const time = input.reminderTime;
    if (time !== null && (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))
      throw new InputError("Reminders use a time like 08:30.");
    changes.reminder_time = time as string | null;
  }
  if ("pet" in input) {
    const pet = input.pet as Record<string, unknown> | null;
    if (typeof pet !== "object" || !pet) throw new InputError("Describe the Tako as an object.");
    if ("name" in pet) changes.pet_name = text(pet.name, "Tako's name", 24, 1);
    if ("color" in pet) {
      if (!isColor(pet.color)) throw new InputError(`Tako comes in ${COLORS.join(", ")}.`);
      changes.pet_color = pet.color;
    }
    if ("personality" in pet) {
      if (!isPersonality(pet.personality)) throw new InputError("Pick one of Tako's personalities.");
      changes.pet_personality = pet.personality;
    }
    if ("pattern" in pet) {
      const unlocks = patternLevel(pet.pattern);
      if (unlocks === null) throw new InputError("That pattern doesn't exist.");
      // A look the Tako already wears stays, even if its level dropped since.
      if (unlocks > level && pet.pattern !== current?.pet_pattern)
        throw new InputError(`That pattern unlocks at level ${unlocks}.`);
      changes.pet_pattern = pet.pattern as string;
    }
    if ("accessory" in pet) {
      const unlocks = accessoryLevel(pet.accessory);
      if (unlocks === null) throw new InputError("That accessory doesn't exist.");
      if (unlocks > level && pet.accessory !== current?.pet_accessory)
        throw new InputError(`That accessory unlocks at level ${unlocks}.`);
      changes.pet_accessory = pet.accessory as string;
    }
  }
  return changes;
}
