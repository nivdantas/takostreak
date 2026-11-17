import cors from "cors";
import express from "express";
import { config } from "./config";
import authRouter from "./routes/auth";
import habitsRouter from "./routes/habits";
import oauthRouter from "./routes/oauth";
import requestRouter from "./routes/request";
import type { NextFunction, Request, Response } from "express";

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/;

export const app = express();
app.disable("x-powered-by");
app.use(
  cors({
    origin: config.origins ?? (config.production ? config.frontendUrl : LOCAL),
  }),
);
app.use(express.json({ limit: "10kb" }));

app.get("/", (_req: Request, res: Response) => {
  res.json({ message: "Tako backend", status: "Running" });
});
app.use("/request", requestRouter);
app.use("/oauth", oauthRouter);
app.use("/api/habits", habitsRouter);
app.use("/api", authRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Not found" });
});
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status =
    typeof error === "object" && error && "status" in error && error.status === 400
      ? 400
      : 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 400 ? "Bad request" : "Internal server error" });
});
