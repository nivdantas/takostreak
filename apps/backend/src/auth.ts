import jwt from "jsonwebtoken";
import { config } from "./config";
import type { NextFunction, Request, Response } from "express";

export interface Session {
  id: number;
  email: string;
}
export interface AuthedRequest extends Request {
  user?: Session;
}

export const signToken = (session: Session) =>
  jwt.sign(session, config.jwtSecret, { expiresIn: "7d" });

/** Requires `Authorization: Bearer <token>` and attaches the session. */
export function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const [scheme, token] = (req.headers.authorization ?? "").split(" ");
  if (scheme !== "Bearer" || !token)
    return res.status(401).json({ error: "Unauthorized" });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (
      typeof payload !== "object" ||
      typeof payload.id !== "number" ||
      typeof payload.email !== "string"
    )
      throw new Error("Malformed session");
    req.user = { id: payload.id, email: payload.email };
    next();
  } catch {
    res.status(401).json({ error: "Unauthorized" });
  }
}
