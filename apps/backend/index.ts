import cors from "cors";
import express from "express";
import { Database } from "bun:sqlite";
import type { Request, Response } from "express";

const db = new Database("./db/tako.sqlite");
const app = express();
const port = process.env.PORT || 8000;
app.use(cors());
app.use(express.json());
app.get("/", (req: Request, res: Response) => {
  console.log("Hello BackEnd!");
  res.json({ message: "Hello BackEnd", status: "Running" });
});
app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
