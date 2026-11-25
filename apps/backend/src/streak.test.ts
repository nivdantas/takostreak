import { describe, expect, test } from "bun:test";
import { isDay, isTimeZone, localDay, localTime, mondayOf, shiftDay } from "./days";
import { simulate } from "./streak";
import type { Entry, Timeline } from "./streak";
import { growth, milestones } from "./tako";
import type { Schedule } from "./streak";

const daily: Schedule = { kind: "daily", days: 127, target: 3 };
/** Monday, Wednesday and Friday. */
const mwf: Schedule = { kind: "weekdays", days: (1 << 1) | (1 << 3) | (1 << 5), target: 3 };
const weekly = (target: number): Schedule => ({ kind: "weekly", days: 127, target });

/** Counts of 1 for each listed day. */
const done = (...days: Array<string>) => new Map(days.map((day) => [day, 1]));
/** `n` consecutive days ending on `last`. */
const run = (last: string, n: number) =>
  Array.from({ length: n }, (_, index) => shiftDay(last, index - n + 1));

describe("days", () => {
  test("are validated as real calendar dates", () => {
    expect(isDay("2026-11-24")).toBe(true);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("24/11/2026")).toBe(false);
  });
  test("shift across months and years, and weeks start on Monday", () => {
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(mondayOf("2026-11-29")).toBe("2026-11-23"); // a Sunday
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
  });
  test("follow the user's time zone", () => {
    const now = new Date("2026-11-24T02:30:00Z");
    expect(localDay(now, "UTC")).toBe("2026-11-24");
    expect(localDay(now, "America/Manaus")).toBe("2026-11-23");
    expect(localTime(now, "America/Manaus")).toBe("22:30");
    expect(isTimeZone("America/Sao_Paulo")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
  });
});

describe("daily habits", () => {
  test("count consecutive days ending today", () => {
    const sim = simulate(daily, 1, done(...run("2026-11-24", 3)), "2026-11-20", "2026-11-24");
    expect(sim.streak).toBe(3);
    expect(sim.doneToday).toBe(true);
    expect(sim.total).toBe(3);
  });

  test("keep yesterday's run while today is in progress", () => {
    const sim = simulate(daily, 1, done(...run("2026-11-23", 2)), "2026-11-22", "2026-11-24");
    expect(sim.streak).toBe(2);
    expect(sim.days.at(-1)!.status).toBe("pending");
  });

  test("reset after a missed day with no freeze", () => {
    const sim = simulate(daily, 1, done("2026-11-20", "2026-11-21", "2026-11-23"), "2026-11-20", "2026-11-24");
    expect(sim.streak).toBe(1);
    expect(sim.best).toBe(2);
    expect(sim.days.find((day) => day.day === "2026-11-22")!.status).toBe("missed");
  });

  test("bank a freeze every seven days, up to two, and spend one on a missed day", () => {
    const history = run("2026-11-14", 14); // two full weeks: two freezes
    const sim = simulate(daily, 1, done(...history, "2026-11-16"), "2026-11-01", "2026-11-16");
    expect(sim.days.find((day) => day.day === "2026-11-15")!.status).toBe("frozen");
    expect(sim.streak).toBe(15);
    expect(sim.freezes).toBe(1);

    const long = simulate(daily, 1, done(...run("2026-11-24", 30)), "2026-10-26", "2026-11-24");
    expect(long.freezes).toBe(2);
  });

  test("a freeze never revives a run that already ended", () => {
    const sim = simulate(daily, 1, done("2026-11-20"), "2026-11-20", "2026-11-24");
    expect(sim.streak).toBe(0);
    expect(sim.freezes).toBe(0);
  });

  test("count goals: a partial day is not done", () => {
    const counts = new Map([
      ["2026-11-22", 8],
      ["2026-11-23", 5],
      ["2026-11-24", 3],
    ]);
    const sim = simulate(daily, 8, counts, "2026-11-22", "2026-11-24");
    expect(sim.days.map((day) => day.status)).toEqual(["done", "partial", "pending"]);
    expect(sim.streak).toBe(0);
    expect(sim.countToday).toBe(3);
    expect(sim.doneToday).toBe(false);
  });
});

describe("weekday habits", () => {
  // 2026-11-23 is a Monday.
  test("skip unscheduled days without breaking", () => {
    const sim = simulate(mwf, 1, done("2026-11-16", "2026-11-18", "2026-11-20", "2026-11-23"), "2026-11-16", "2026-11-24");
    expect(sim.streak).toBe(4);
    expect(sim.scheduledToday).toBe(false); // Tuesday
    expect(sim.days.find((day) => day.day === "2026-11-21")!.status).toBe("off");
  });

  test("break on a missed scheduled day", () => {
    const sim = simulate(mwf, 1, done("2026-11-16", "2026-11-20"), "2026-11-16", "2026-11-23");
    expect(sim.streak).toBe(1);
    expect(sim.days.find((day) => day.day === "2026-11-18")!.status).toBe("missed");
  });

  test("count an extra day as a bonus", () => {
    const sim = simulate(mwf, 1, done("2026-11-16", "2026-11-17", "2026-11-18"), "2026-11-16", "2026-11-18");
    expect(sim.streak).toBe(3);
  });
});

describe("times-a-week habits", () => {
  test("count weeks that reach the target", () => {
    const sim = simulate(
      weekly(3),
      1,
      done("2026-11-09", "2026-11-11", "2026-11-13", "2026-11-16", "2026-11-17", "2026-11-19", "2026-11-23"),
      "2026-11-09",
      "2026-11-24",
    );
    expect(sim.unit).toBe("week");
    expect(sim.streak).toBe(2);
    expect(sim.week).toEqual({ done: 1, target: 3 });
  });

  test("a short week breaks the run, but the current and first weeks never do", () => {
    const sim = simulate(
      weekly(2),
      1,
      done("2026-11-04", "2026-11-09", "2026-11-10", "2026-11-16", "2026-11-24"),
      "2026-11-04",
      "2026-11-24",
    );
    // First week (Nov 2) is lenient, Nov 9 meets it, Nov 16 falls short, Nov 23 is in progress.
    expect(sim.streak).toBe(0);
    expect(sim.best).toBe(1);
  });
});

test("Tako grows with completed days", () => {
  expect(growth(0)).toMatchObject({ level: 1, stage: "hatchling", next: 3 });
  expect(growth(7)).toMatchObject({ level: 3, stage: "sprout", current: 7, next: 14 });
  expect(growth(400)).toMatchObject({ level: 9, stage: "legend", next: null });
});

test("milestones follow the best streak", () => {
  expect(milestones("day", 31).filter((m) => m.reached).map((m) => m.threshold)).toEqual([7, 30]);
  expect(milestones("week", 4)[0]).toEqual({ threshold: 4, reached: true });
});

describe("editing a habit never rewrites its past", () => {
  test("each day keeps the goal it was logged under", () => {
    const entries = new Map<string, Entry>([
      ["2026-11-22", { count: 1, goal: 1 }],
      ["2026-11-23", { count: 1, goal: 1 }],
      ["2026-11-24", { count: 1, goal: 1 }],
    ]);
    const sim = simulate(daily, 8, entries, "2026-11-22", "2026-11-24");
    expect(sim.days.map((day) => day.status)).toEqual(["done", "done", "pending"]);
    expect(sim.streak).toBe(2);
    expect(sim.total).toBe(2);
  });

  test("a new weekday schedule applies from the day it changed", () => {
    // Mon/Wed/Fri until Sunday Nov 22, then every day. Tuesday Nov 17 was a rest day then.
    const timeline: Timeline = { current: daily, history: [{ until: "2026-11-22", schedule: mwf }] };
    const sim = simulate(timeline, 1, done("2026-11-16", "2026-11-18", "2026-11-20", "2026-11-23", "2026-11-24"), "2026-11-16", "2026-11-24");
    expect(sim.streak).toBe(5);
    expect(sim.days.find((day) => day.day === "2026-11-17")!.status).toBe("off");
  });

  test("switching between days and weeks starts a new run and keeps each unit's best", () => {
    const timeline: Timeline = { current: weekly(2), history: [{ until: "2026-11-15", schedule: daily }] };
    const sim = simulate(timeline, 1, done(...run("2026-11-15", 10), "2026-11-16", "2026-11-17"), "2026-11-06", "2026-11-24");
    expect(sim.unit).toBe("week");
    expect(sim.streak).toBe(1);
    expect(sim.best).toBe(1);
    const back: Timeline = { current: daily, history: [{ until: "2026-11-15", schedule: daily }, { until: "2026-11-22", schedule: weekly(2) }] };
    expect(simulate(back, 1, done(...run("2026-11-15", 10), "2026-11-23"), "2026-11-06", "2026-11-24").best).toBe(10);
  });

  test("partial work on a rest day doesn't count against the habit", () => {
    const counts = new Map([["2026-11-17", 2]]);
    const sim = simulate(mwf, 5, counts, "2026-11-16", "2026-11-18");
    expect(sim.days.find((day) => day.day === "2026-11-17")!.status).toBe("off");
  });

  test("a weekly habit that reached its target isn't due for the rest of the week", () => {
    const sim = simulate(weekly(2), 1, done("2026-11-23", "2026-11-24"), "2026-11-23", "2026-11-26");
    expect(sim.week).toEqual({ done: 2, target: 2 });
    expect(sim.scheduledToday).toBe(false);
  });
});
