# TakoStreak

A habit-streak tracker, still a work in progress: a React front end and an Express API on Bun with SQLite.

## Status

**Works today**

- Landing, sign-in and sign-up pages in React.
- Email sign-up and sign-in in the API. Passwords are stored as bcrypt hashes. Sign-in returns a JWT, and `GET /api/user` accepts it as a `Bearer` token.
- The first part of Google sign-in. The Google button on `/login` gets a consent URL from the API, and the `/oauth` callback exchanges the code and verifies the Google ID token.

**Planned**

- Connect the sign-in and sign-up forms to the API (they don't send requests yet) and add input validation.
- Finish Google sign-in: save new users and return a JWT, as email sign-in does.
- Create the database tables at startup.
- Read the JWT secret from an environment variable instead of a hardcoded value.
- Streak tracking itself, the core feature. It isn't started yet.

## Tech stack

- Monorepo: Bun workspaces, TypeScript
- Front end (`apps/frontend`): React 19, TanStack Router, Tailwind CSS 4, Vite 7
- Back end (`apps/backend`): Express 5 on Bun, SQLite through `bun:sqlite`, bcryptjs, jsonwebtoken, google-auth-library
- Tooling: ESLint, Prettier

## Architecture

```mermaid
flowchart LR
  web["Front end<br/>React + Vite, port 3000"] -->|fetch| api["Express API on Bun<br/>port 8000"]
  api -->|bun:sqlite| db[("SQLite<br/>tako.sqlite")]
  web -->|consent screen| google["Google OAuth 2.0"]
  google -->|redirect with code| api
  api -->|"exchange code, verify ID token"| google
```

On email sign-in the API signs a JWT with `jsonwebtoken`. Protected routes read it from the `Authorization: Bearer <token>` header.

| Method | Path | What it does |
| --- | --- | --- |
| `GET` | `/` | Health check |
| `POST` | `/api/register` | Create a user from `username`, `email` and `password` |
| `POST` | `/api/login` | Check email and password, return a JWT |
| `GET` | `/api/user` | Return the signed-in user's name and email |
| `POST` | `/request` | Return a Google consent URL |
| `GET` | `/oauth` | Google callback, then redirect to the `/page` placeholder |

## Run locally

You need Bun (tested with 1.4.5) and Node.js 20.19+ or 22.12+, which Vite 7 runs on (tested with 22).

```sh
bun install
cp apps/.env.example apps/.env   # optional: Google client ID and secret
```

The backend creates `apps/backend/src/db/tako.sqlite` on first start, but not the `users` table yet. Create the table once:

```sh
bun -e 'import { Database } from "bun:sqlite";
new Database("apps/backend/src/db/tako.sqlite").run(`CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  google_id TEXT UNIQUE
)`);'
```

Then start the apps:

```sh
bun run dev            # API on http://localhost:8000, front end on http://localhost:3000
bun run dev:backend    # API only, restarts when files change
bun run dev:frontend   # front end only
```

Google sign-in needs an OAuth client from Google Cloud with `http://127.0.0.1:8000/oauth` as an authorized redirect URI. Put its ID and secret in `apps/.env`. Keep the API on port 8000, because the front end and the redirect URI expect it.

To build the front end (Vite build, then a TypeScript check):

```sh
cd apps/frontend && bun run build
```

## Project structure

```text
apps/
  backend/src/
    index.ts            Express app: register, login, /api/user, JWT check
    routes/request.ts   Google consent URL
    routes/oauth.ts     Google callback
    db/                 SQLite database, created on first start, not committed
  frontend/src/
    routes/             file-based routes: /, /login, /register, /page
    components/         sections of the home, login and register pages
package.json            workspaces and dev scripts
```

## License

MIT. See [LICENSE](LICENSE).

## Em português

O TakoStreak é um app para acompanhar sequências (streaks) de hábitos, ainda em desenvolvimento.
É um monorepo Bun, com front-end em React, TanStack Router e Tailwind, e uma API em Express com SQLite.
Hoje a API já faz cadastro e login por e-mail (senha com bcrypt, sessão com JWT) e parte do login com Google.
Ainda falta ligar os formulários à API, concluir o login com Google e criar o controle de sequências.
Para rodar localmente, siga a seção "Run locally".
