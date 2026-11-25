import { db } from "./db";

/**
 * Shared streaks are between exactly two friends. These keep that true as
 * habits are archived, deleted, or leave a share.
 */

/** Takes a habit out of its share; a share left with one member ends. */
export function leaveShare(habitId: number) {
  const row = db.query("SELECT share_id FROM habits WHERE id = ?").get(habitId) as {
    share_id: number | null;
  } | null;
  db.query("DELETE FROM share_requests WHERE habit_id = ?").run(habitId);
  if (!row?.share_id) return;
  db.query("UPDATE habits SET share_id = NULL WHERE id = ?").run(habitId);
  dissolveIfAlone(row.share_id);
}

export function dissolveIfAlone(shareId: number) {
  const { count } = db
    .query("SELECT COUNT(*) AS count FROM habits WHERE share_id = ?")
    .get(shareId) as { count: number };
  if (count < 2) {
    db.query("UPDATE habits SET share_id = NULL WHERE share_id = ?").run(shareId);
    db.query("DELETE FROM shares WHERE id = ?").run(shareId);
  }
}

/** Ends every share left with fewer than two members, after accounts or habits go. */
export function dissolveOrphans() {
  const lonely = db
    .query(
      `SELECT id FROM shares WHERE (SELECT COUNT(*) FROM habits WHERE habits.share_id = shares.id) < 2`,
    )
    .all() as Array<{ id: number }>;
  for (const { id } of lonely) dissolveIfAlone(id);
}

/** Whether the habit is in a share with someone else. */
export function isShared(habit: { id: number; share_id: number | null }) {
  if (!habit.share_id) return false;
  return Boolean(
    db.query("SELECT 1 FROM habits WHERE share_id = ? AND id != ?").get(habit.share_id, habit.id),
  );
}
