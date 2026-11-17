/** Calendar days as `YYYY-MM-DD`. The client sends its own local day. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function shiftDay(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

/** Time zones put the client at most one calendar day from the server. */
export function isNear(day: string, now = new Date()) {
  const server = now.toISOString().slice(0, 10);
  return [-1, 0, 1].some((offset) => shiftDay(server, offset) === day);
}

/**
 * Consecutive checked days ending today. A streak survives until the end of
 * the following day, so yesterday's run still counts before today's check-in.
 */
export function streakLength(days: Iterable<string>, today: string) {
  const done = new Set(days);
  let cursor = done.has(today) ? today : shiftDay(today, -1);
  let length = 0;
  while (done.has(cursor)) {
    length += 1;
    cursor = shiftDay(cursor, -1);
  }
  return length;
}

/** The seven days ending today, oldest first. */
export function week(days: Iterable<string>, today: string) {
  const done = new Set(days);
  return Array.from({ length: 7 }, (_, index) => done.has(shiftDay(today, index - 6)));
}
