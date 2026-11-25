import type { StreakUnit } from "./streak";

/**
 * Every habit has its own Tako. It grows with the habit's completed days, and
 * looks and accessories unlock as it levels up.
 */
export const COLORS = [
  "peach",
  "coral",
  "rose",
  "lilac",
  "sky",
  "mint",
  "butter",
  "cocoa",
] as const;

export const PERSONALITIES = ["cheerful", "calm", "cheeky", "sleepy"] as const;

/** Each option unlocks at a level. */
export const PATTERNS = { plain: 1, freckles: 1, spots: 3, stripes: 5 } as const;
export const ACCESSORIES = {
  none: 1,
  bow: 2,
  leaf: 3,
  cap: 4,
  glasses: 5,
  scarf: 6,
  flower: 7,
  crown: 9,
} as const;

/** Completed days needed to reach each level, starting at level 1. */
export const LEVELS = [0, 3, 7, 14, 30, 60, 100, 180, 365] as const;

export type Stage = "hatchling" | "sprout" | "tako" | "grand" | "legend";

export function growth(total: number) {
  let level = 1;
  LEVELS.forEach((threshold, index) => {
    if (total >= threshold) level = index + 1;
  });
  const stage: Stage =
    level >= 9 ? "legend" : level >= 7 ? "grand" : level >= 5 ? "tako" : level >= 3 ? "sprout" : "hatchling";
  return {
    level,
    stage,
    total,
    current: LEVELS[level - 1]!,
    next: LEVELS[level] ?? null,
  };
}

export const MILESTONES: Record<StreakUnit, Array<number>> = {
  day: [7, 30, 100, 365],
  week: [4, 12, 26, 52],
};

export const milestones = (unit: StreakUnit, best: number) =>
  MILESTONES[unit].map((threshold) => ({ threshold, reached: best >= threshold }));

export const isColor = (value: unknown): value is (typeof COLORS)[number] =>
  COLORS.includes(value as (typeof COLORS)[number]);
export const isPersonality = (value: unknown): value is (typeof PERSONALITIES)[number] =>
  PERSONALITIES.includes(value as (typeof PERSONALITIES)[number]);

/** The level an option unlocks at, or null when it isn't an option. */
export const patternLevel = (value: unknown) =>
  typeof value === "string" && Object.hasOwn(PATTERNS, value)
    ? PATTERNS[value as keyof typeof PATTERNS]
    : null;
export const accessoryLevel = (value: unknown) =>
  typeof value === "string" && Object.hasOwn(ACCESSORIES, value)
    ? ACCESSORIES[value as keyof typeof ACCESSORIES]
    : null;
