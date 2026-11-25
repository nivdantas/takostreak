import cors from "cors";
import express from "express";
import { config } from "./config";
import { InputError } from "./habit-view";
import authRouter from "./routes/auth";
import friendsRouter from "./routes/friends";
import habitsRouter from "./routes/habits";
import privacyRouter from "./routes/privacy";
import pushRouter from "./routes/push";
import socialRouter from "./routes/social";
import type { NextFunction, Request, Response } from "express";

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/;

export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", "loopback");
const allowed = [config.frontendUrl, ...config.origins];
app.use(
  cors({
    origin: (origin, callback) =>
      callback(null, !origin || allowed.includes(origin) || (!config.production && LOCAL.test(origin))),
  }),
);
// Sign-in callbacks come first: Apple posts a form, not JSON.
app.use(socialRouter);
app.use(express.json({ limit: "20kb" }));

app.get("/", (_req: Request, res: Response) => {
  res.json({ message: "Tako backend", status: "Running" });
});
app.use("/privacy", privacyRouter);
app.use("/api/habits", habitsRouter);
app.use("/api/friends", friendsRouter);
app.use("/api/push", pushRouter);
app.use("/api", authRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Not found" });
});
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof InputError) return res.status(400).json({ error: error.message });
  const status =
    typeof error === "object" && error && "status" in error && error.status === 400 ? 400 : 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 400 ? "Bad request" : "Internal server error" });
});
