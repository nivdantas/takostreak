import path from "node:path";
import jwt from "jsonwebtoken";
import cors from "cors";
import express from "express";
import { Database } from "bun:sqlite";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import requestRouter from "./routes/request";
import oauthRouter from "./routes/oauth";
import type { JwtPayload } from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";

interface IGetUserAuthInfoRequest extends Request {
  user?: CustomJwtPayload;
}

interface CustomJwtPayload extends JwtPayload {
  email: string;
  id: string;
}

interface PassHash {
  password_hash: string;
}

interface User {
  username: string;
  email: string;
}
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const db = new Database("./db/tako.sqlite");
const app = express();
const port = process.env.PORT || 8000;
app.use(cors());
app.use(express.json());

app.use("/request", requestRouter);
app.use("/oauth", oauthRouter);

const verifyToken = (
  req: IGetUserAuthInfoRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers["authorization"];
  console.log(authHeader);
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  jwt.verify(token, "secret", (err, decoded) => {
    if (err) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    req.user = decoded as CustomJwtPayload;
    next();
  });
};

app.post("/api/register", async (req: Request, res: Response) => {
  try {
    const existingUser = db
      .query("SELECT * FROM users WHERE email = ?")
      .get(req.body.email);
    if (existingUser) {
      return res.status(400).json({ error: "Email already exists!" });
    }
    const hashedPassword = await bcrypt.hash(req.body.password, 10);

    db.query(
      `INSERT INTO "users"("username", "email", "password_hash") VALUES (?, ?, ?)`,
    ).run(req.body.username, req.body.email, hashedPassword);

    res.status(201).json({ message: "User registered successfuly" });
  } catch (error) {
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/login", async (req: Request, res: Response) => {
  try {
    const user = db
      .query(`SELECT * FROM "users" WHERE "email"=(?)`)
      .get(req.body.email);
    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    const password: PassHash = db
      .query(`SELECT "password_hash" FROM "users" WHERE "email"=(?)`)
      .get(req.body.email) as PassHash;
    const passwordMatch = await bcrypt.compare(
      req.body.password,
      password.password_hash,
    );
    if (!passwordMatch) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const token = jwt.sign({ email: req.body.email }, "secret");
    res.status(200).json({ token });
  } catch (error) {
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get(
  "/api/user",
  verifyToken,
  (req: IGetUserAuthInfoRequest, res: Response) => {
    try {
      const user = db
        .query(`SELECT * FROM "users" WHERE "email"=(?)`)
        .get(req.user!.email) as User | undefined;
      console.log(user);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }
      res.status(200).json({
        username: user.username,
        email: user.email,
      });
    } catch (error) {
      res.status(500).json({ error: "Internal server error" });
    }
  },
);

app.get("/", (req: Request, res: Response) => {
  console.log("Hello BackEnd!");
  res.json({ message: "Hello BackEnd", status: "Running" });
});
app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
