import { daysBetween, mondayOf, shiftDay, weekday } from "./days";

export type ScheduleKind = "daily" | "weekdays" | "weekly";
export interface Schedule {
  kind: ScheduleKind;
  /** Bitmask of weekdays for `weekdays`: bit 0 is Sunday, bit 6 Saturday. */
  days: number;
  /** Days per week for `weekly`. */
  target: number;
}
export type StreakUnit = "day" | "week";
export type DayStatus = "done" | "partial" | "missed" | "frozen" | "off" | "pending";

/**
 * A habit's schedules over time: `current` applies from the day after the
 * last `history` entry; each history entry applied up to and including `until`.
 */
export interface Timeline {
  current: Schedule;
  history: Array<{ until: string; schedule: Schedule }>;
}

/** A day's progress, judged against the goal that was in force when it was logged. */
export interface Entry {
  count: number;
  goal: number;
}

export interface DayState {
  day: string;
  status: DayStatus;
  count: number;
}

export interface Simulation {
  unit: StreakUnit;
  streak: number;
  best: number;
  /** Banked freezes, at most `MAX_FREEZES`. */
  freezes: number;
  /** Days ever completed. */
  total: number;
  /** Whether today still asks for a check-in (or already got one). */
  scheduledToday: boolean;
  countToday: number;
  doneToday: boolean;
  /** For `weekly`: days done this week against the target. */
  week: { done: number; target: number } | null;
  /** Every day from the start to today, oldest first. */
  days: Array<DayState>;
}

export const MAX_FREEZES = 2;
/** A freeze is earned for every this many consecutive units. */
export const FREEZE_EVERY: Record<StreakUnit, number> = { day: 7, week: 4 };

export const unitOf = (schedule: Schedule): StreakUnit => (schedule.kind === "weekly" ? "week" : "day");

export const isScheduled = (schedule: Schedule, day: string) =>
  schedule.kind !== "weekdays" || (schedule.days & (1 << weekday(day))) !== 0;

const timelineOf = (schedule: Schedule | Timeline): Timeline =>
  "current" in schedule ? schedule : { current: schedule, history: [] };

/** The schedule that applied on `day`. */
export function scheduleAt(timeline: Timeline, day: string) {
  let found: { until: string; schedule: Schedule } | undefined;
  for (const entry of timeline.history)
    if (entry.until >= day && (!found || entry.until < found.until)) found = entry;
  return found ? found.schedule : timeline.current;
}

interface State extends DayState {
  done: boolean;
}

/**
 * Replays a habit's history from its first day to today.
 *
 * Everything is derived from check-ins, so undoing or fixing a past day
 * always yields a consistent streak. Each day is judged by the goal it was
 * logged under and the schedule in force that day, so editing a habit never
 * rewrites its past. A run is consecutive completed units: days for daily and
 * weekday habits, weeks for "N times a week"; switching between the two starts
 * a new run, and the best run is kept per unit. Today never breaks a run while
 * it is in progress. Every `FREEZE_EVERY` units bank a freeze (at most
 * `MAX_FREEZES`); a banked freeze covers one missed unit of a live run instead
 * of resetting it. Days outside a weekday schedule never break a run, and
 * still add to it when done.
 */
export function simulate(
  schedule: Schedule | Timeline,
  goal: number,
  entries: Map<string, Entry | number>,
  start: string,
  today: string,
): Simulation {
  const timeline = timelineOf(schedule);
  const first = daysBetween(start, today) < 0 ? today : start;
  const length = daysBetween(first, today) + 1;
  const days: Array<State> = [];
  let total = 0;
  for (let index = 0; index < length; index++) {
    const day = shiftDay(first, index);
    const raw = entries.get(day);
    const entry = typeof raw === "number" ? { count: raw, goal } : raw;
    const count = entry?.count ?? 0;
    // Today follows the current goal; earlier days keep the goal they were logged under.
    const done = count >= (day === today ? goal : (entry?.goal ?? goal));
    if (done) total += 1;
    days.push({ day, count, done, status: "off" });
  }

  // Split the days into eras that share a unit; each era keeps its own run.
  const eras: Array<{ unit: StreakUnit; days: Array<State> }> = [];
  for (const state of days) {
    const unit = unitOf(scheduleAt(timeline, state.day));
    const last = eras[eras.length - 1];
    if (last && last.unit === unit) last.days.push(state);
    else eras.push({ unit, days: [state] });
  }
  const best: Record<StreakUnit, number> = { day: 0, week: 0 };
  let result = { streak: 0, freezes: 0, week: null as Simulation["week"] };
  eras.forEach((era, index) => {
    const final = index === eras.length - 1;
    const run =
      era.unit === "week"
        ? weeks(timeline, era.days, today, final)
        : daily(timeline, era.days, today);
    best[era.unit] = Math.max(best[era.unit], run.best);
    if (final) result = run;
  });

  const unit = unitOf(timeline.current);
  const last = days[days.length - 1]!;
  const scheduledToday =
    unit === "week"
      ? last.done || (result.week ? result.week.done < result.week.target : true)
      : isScheduled(timeline.current, today);
  return {
    unit,
    streak: result.streak,
    best: best[unit],
    freezes: result.freezes,
    week: result.week,
    total,
    days: days.map(({ day, status, count }) => ({ day, status, count })),
    countToday: last.count,
    doneToday: last.done,
    scheduledToday,
  };
}

function daily(timeline: Timeline, days: Array<State>, today: string) {
  let run = 0;
  let best = 0;
  let bank = 0;
  for (const state of days) {
    const scheduled = isScheduled(scheduleAt(timeline, state.day), state.day);
    const partial = state.count > 0 && !state.done;
    if (state.done) {
      state.status = "done";
      run += 1;
      if (run % FREEZE_EVERY.day === 0) bank = Math.min(MAX_FREEZES, bank + 1);
    } else if (state.day === today) {
      state.status = scheduled ? "pending" : "off";
    } else if (!scheduled) {
      // Partial work on a rest day never counts against the habit.
      state.status = "off";
    } else if (bank > 0 && run > 0) {
      bank -= 1;
      state.status = "frozen";
    } else {
      state.status = partial ? "partial" : "missed";
      run = 0;
    }
    best = Math.max(best, run);
  }
  return { streak: run, best, freezes: bank, week: null };
}

function weeks(timeline: Timeline, days: Array<State>, today: string, final: boolean) {
  const thisWeek = mondayOf(today);
  const firstWeek = mondayOf(days[0]!.day);
  const lastWeek = mondayOf(days[days.length - 1]!.day);
  let run = 0;
  let best = 0;
  let bank = 0;
  let current: Simulation["week"] = null;
  const groups = new Map<string, Array<State>>();
  for (const state of days) {
    const key = mondayOf(state.day);
    const group = groups.get(key) ?? [];
    group.push(state);
    groups.set(key, group);
    if (state.done) state.status = "done";
    else if (state.day === today) state.status = "pending";
    else state.status = state.count > 0 ? "partial" : "off";
  }
  for (const [monday, group] of groups) {
    const target = scheduleAt(timeline, group[group.length - 1]!.day).target;
    const done = group.filter((state) => state.done).length;
    if (monday === thisWeek) current = { done, target };
    if (done >= target) {
      run += 1;
      if (run % FREEZE_EVERY.week === 0) bank = Math.min(MAX_FREEZES, bank + 1);
    } else if (monday === thisWeek || monday === firstWeek || (!final && monday === lastWeek)) {
      // The current week is still in progress, and a week cut short by the
      // habit starting or its schedule changing may not have had enough days.
    } else if (bank > 0 && run > 0) {
      bank -= 1;
      for (const state of group) if (state.status !== "done") state.status = "frozen";
    } else {
      run = 0;
    }
    best = Math.max(best, run);
  }
  return { streak: run, best, freezes: bank, week: current };
}
