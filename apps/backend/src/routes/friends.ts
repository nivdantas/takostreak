import { randomBytes } from "node:crypto";
import express from "express";
import { requireUser } from "../auth";
import { config } from "../config";
import { db } from "../db";
import { present } from "../habit-view";
import { dissolveOrphans, isShared } from "../shares";
import { MAX_HABITS } from "./habits";
import type { AuthedRequest } from "../auth";
import type { HabitRow } from "../db";
import type { Response } from "express";

const router = express.Router();
router.use(requireUser);

const pair = (x: number, y: number) => (x < y ? [x, y] : [y, x]) as [number, number];
const INVITE_DAYS = 7;

router.get("/", (req: AuthedRequest, res: Response) => {
  const id = req.user!.id;
  const friends = db
    .query(
      `SELECT users.id, users.username FROM friendships
       JOIN users ON users.id = CASE WHEN friendships.user_a = ? THEN friendships.user_b ELSE friendships.user_a END
       WHERE ? IN (friendships.user_a, friendships.user_b)
       ORDER BY users.username COLLATE NOCASE`,
    )
    .all(id, id);
  const requests = (
    db
      .query(
        `SELECT share_requests.id, users.id AS from_id, users.username AS from_name,
                habits.name, habits.emoji, habits.goal, habits.unit
         FROM share_requests
         JOIN users ON users.id = share_requests.from_user
         JOIN habits ON habits.id = share_requests.habit_id
         WHERE share_requests.to_user = ? ORDER BY share_requests.id DESC`,
      )
      .all(id) as Array<{
      id: number;
      from_id: number;
      from_name: string;
      name: string;
      emoji: string;
      goal: number;
      unit: string;
    }>
  ).map((row) => ({
    id: row.id,
    from: { id: row.from_id, username: row.from_name },
    habit: { name: row.name, emoji: row.emoji, goal: row.goal, unit: row.unit },
  }));
  res.json({ friends, requests });
});

/** A one-week invite link; whoever opens it signed in becomes a friend. */
router.post("/invites", (req: AuthedRequest, res: Response) => {
  const token = randomBytes(18).toString("base64url");
  const expires = new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString();
  db.query("DELETE FROM invites WHERE expires_at < ?").run(new Date().toISOString());
  db.query("INSERT INTO invites (token, user_id, expires_at) VALUES (?, ?, ?)").run(
    token,
    req.user!.id,
    expires,
  );
  res.status(201).json({ token, url: `${config.frontendUrl}/invite/${token}`, expiresAt: expires });
});

/** Who sent an invite, so the page can ask before accepting. */
router.get("/invites/:token", (req: AuthedRequest, res: Response) => {
  const invite = db
    .query(
      `SELECT users.id, users.username FROM invites JOIN users ON users.id = invites.user_id
       WHERE invites.token = ? AND invites.expires_at > ?`,
    )
    .get(req.params.token!, new Date().toISOString()) as { id: number; username: string } | null;
  if (!invite) return res.status(404).json({ error: "This invite has expired or doesn't exist." });
  res.json({ from: invite, self: invite.id === req.user!.id });
});

router.post("/invites/:token/accept", (req: AuthedRequest, res: Response) => {
  const invite = db
    .query("SELECT user_id FROM invites WHERE token = ? AND expires_at > ?")
    .get(req.params.token!, new Date().toISOString()) as { user_id: number } | null;
  if (!invite) return res.status(404).json({ error: "This invite has expired or doesn't exist." });
  if (invite.user_id === req.user!.id)
    return res.status(400).json({ error: "That's your own invite. Send it to a friend!" });
  const [a, b] = pair(invite.user_id, req.user!.id);
  db.query("INSERT OR IGNORE INTO friendships (user_a, user_b) VALUES (?, ?)").run(a, b);
  const friend = db.query("SELECT id, username FROM users WHERE id = ?").get(invite.user_id);
  res.json({ friend });
});

/** Unfriends, and stops any streaks shared between the two. */
router.delete("/:id", (req: AuthedRequest, res: Response) => {
  const friendId = Number(req.params.id);
  const [a, b] = pair(friendId, req.user!.id);
  db.transaction(() => {
    db.query("DELETE FROM friendships WHERE user_a = ? AND user_b = ?").run(a, b);
    db.query(
      `DELETE FROM share_requests WHERE (from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?)`,
    ).run(a, b, b, a);
    // Streaks the two shared stop being shared.
    db.query(
      `UPDATE habits SET share_id = NULL
       WHERE user_id IN (?, ?) AND share_id IN (
         SELECT share_id FROM habits WHERE share_id IS NOT NULL AND user_id IN (?, ?)
         GROUP BY share_id HAVING COUNT(DISTINCT user_id) = 2)`,
    ).run(a, b, a, b);
    dissolveOrphans();
  })();
  res.status(204).end();
});

/** Accepting a shared streak adds a matching habit, linked to the friend's. */
router.post("/requests/:id/accept", (req: AuthedRequest, res: Response) => {
  const request = db
    .query("SELECT * FROM share_requests WHERE id = ? AND to_user = ?")
    .get(Number(req.params.id), req.user!.id) as { id: number; habit_id: number } | null;
  if (!request) return res.status(404).json({ error: "Invitation not found" });
  const source = db.query("SELECT * FROM habits WHERE id = ?").get(request.habit_id) as HabitRow;
  const refuse = (status: number, error: string) => {
    db.query("DELETE FROM share_requests WHERE id = ?").run(request.id);
    return res.status(status).json({ error });
  };
  if (source.archived_at) return refuse(410, "That habit was archived, so the invitation expired.");
  if (isShared(source)) return refuse(409, "That streak is already shared with someone else.");
  const { count } = db
    .query("SELECT COUNT(*) AS count FROM habits WHERE user_id = ?")
    .get(req.user!.id) as { count: number };
  if (count >= MAX_HABITS)
    return res.status(400).json({ error: `Tako can look after ${MAX_HABITS} habits at most.` });
  const created = db.transaction(() => {
    let shareId = source.share_id;
    if (!shareId) {
      shareId = Number(db.query("INSERT INTO shares DEFAULT VALUES").run().lastInsertRowid);
      db.query("UPDATE habits SET share_id = ? WHERE id = ?").run(shareId, source.id);
    }
    const { last } = db
      .query("SELECT COALESCE(MAX(position), -1) AS last FROM habits WHERE user_id = ?")
      .get(req.user!.id) as { last: number };
    const { lastInsertRowid } = db
      .query(
        `INSERT INTO habits (user_id, name, emoji, position, schedule_kind, schedule_days,
           weekly_target, goal, unit, share_id, pet_color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        req.user!.id,
        source.name,
        source.emoji,
        last + 1,
        source.schedule_kind,
        source.schedule_days,
        source.weekly_target,
        source.goal,
        source.unit,
        shareId,
        source.pet_color === "peach" ? "sky" : "peach",
      );
    // The habit is now shared; its other invitations are void.
    db.query("DELETE FROM share_requests WHERE habit_id = ?").run(source.id);
    return db.query("SELECT * FROM habits WHERE id = ?").get(Number(lastInsertRowid)) as HabitRow;
  })();
  res.status(201).json(present(created, req.user!));
});

router.delete("/requests/:id", (req: AuthedRequest, res: Response) => {
  db.query("DELETE FROM share_requests WHERE id = ? AND to_user = ?").run(
    Number(req.params.id),
    req.user!.id,
  );
  res.status(204).end();
});

export default router;
