import { expect, test } from "bun:test";
import { isDay, isNear, shiftDay, streakLength, week } from "./streak";

test("days are validated as real calendar dates", () => {
  expect(isDay("2026-11-17")).toBe(true);
  expect(isDay("2026-02-30")).toBe(false);
  expect(isDay("17/11/2026")).toBe(false);
  expect(isDay(20261117)).toBe(false);
});

test("days shift across month and year boundaries", () => {
  expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
});

test("a client day may be one calendar day from the server", () => {
  const now = new Date("2026-11-17T12:00:00Z");
  expect(isNear("2026-11-16", now)).toBe(true);
  expect(isNear("2026-11-18", now)).toBe(true);
  expect(isNear("2026-11-19", now)).toBe(false);
});

test("a streak counts consecutive days ending today", () => {
  expect(streakLength(["2026-11-15", "2026-11-16", "2026-11-17"], "2026-11-17")).toBe(3);
  expect(streakLength([], "2026-11-17")).toBe(0);
});

test("yesterday's run survives until today is over, then resets", () => {
  expect(streakLength(["2026-11-15", "2026-11-16"], "2026-11-17")).toBe(2);
  expect(streakLength(["2026-11-14", "2026-11-15"], "2026-11-17")).toBe(0);
  expect(streakLength(["2026-11-13", "2026-11-15", "2026-11-16"], "2026-11-16")).toBe(2);
});

test("the week is the seven days ending today, oldest first", () => {
  expect(week(["2026-11-11", "2026-11-17", "2026-11-01"], "2026-11-17")).toEqual([
    true,
    false,
    false,
    false,
    false,
    false,
    true,
  ]);
});
