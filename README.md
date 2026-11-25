# TakoStreak

Fluffy streaks for everyone: a small habit tracker about showing up, one day at a time.

- `apps/frontend`: React, TanStack Router, Tailwind 4 (Vite).
- `apps/backend`: Express on Bun, with SQLite (`bun:sqlite`) and JWT sessions.
- `apps/ios`: native SwiftUI app for iPhone, with interactive widgets and Siri Shortcuts. See the [iOS setup guide](apps/ios/README.md).

## Run it

```sh
bun install
cp apps/backend/.env.example apps/backend/.env   # set JWT_SECRET
bun run dev                                      # backend on :8000, frontend on :3000
```

The database and its tables are created on first run at `apps/backend/src/db/tako.sqlite`.

The frontend calls the backend on port 8000 of the host that served the page. Set `VITE_API_URL` to point it elsewhere.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/register` | Create an account (`username`, `email`, `password` of 8+ characters) |
| `POST` | `/api/login` | Exchange email and password for a session token |
| `GET` | `/api/user` | The signed-in user |
| `GET` | `/api/habits` | Habits with their streak and recent days in the account's time zone |
| `POST` | `/api/habits` | Add a habit (`name`) |
| `DELETE` | `/api/habits/:id` | Remove a habit and its check-ins |
| `PUT` / `DELETE` | `/api/habits/:id/checkins/:day` | Mark or clear a day |
| `GET` | `/oauth/start/google` | Start Google sign-in |
| `GET` | `/oauth` | Google's callback; returns to `/login#token=…` |

Everything under `/api/habits` and `/api/user` needs `Authorization: Bearer <token>`.

A streak is the run of consecutive checked days ending today. It survives until the end of the following day, so yesterday's run still counts before today's check-in. Days are the visitor's local calendar days.

Google sign-in is optional. Set `CLIENT_ID` and `CLIENT_SECRET`, and register `<PUBLIC_URL>/oauth` as an authorised redirect URI.

## Checks

```sh
cd apps/backend && bun test
cd apps/frontend && bun run build && bun run lint
```
