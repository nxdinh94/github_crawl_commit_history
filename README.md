# Commit Watch

Commit Watch is a local dashboard for reviewing weekly GitHub contribution activity across public repositories. It runs as a Next.js Node app and stores data in a SQLite file on your computer.

## Requirements

- Node.js `>=22.13.0`
- npm

## Run locally

```powershell
npm install
Copy-Item .env.example .env.local
npm run db:migrate
npm run dev
```

To run with the authenticated GitHub API rate limit, authenticate GitHub CLI once with `gh auth login -h github.com`, then start the app with:

```bash
GITHUB_TOKEN="$(gh auth token)" npm run dev
```

The token is read server-side for the **Run now** crawl and repository detail pages. It is never sent to the browser.

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The app listens on loopback, so it is available only from this computer. Use **Run now** to create a report; scans are not scheduled automatically.

The SQLite database is created at `data/commit-watch.sqlite`. Set `DATABASE_PATH` in `.env.local` to choose another location. Back up this file to preserve repositories, roster, settings, cached commit details, and reports.

## Deploy on Vercel (Turso)

Vercel's filesystem is not persistent, so a local SQLite file would lose data. Use [Turso](https://turso.tech) (hosted libSQL, SQLite-compatible) instead:

1. Create a database: in the Vercel project, **Storage → Create Database → Turso**, or with the Turso CLI (`turso db create commit-watch`, then `turso db show commit-watch --url` and `turso db tokens create commit-watch`).
2. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the Vercel project's environment variables (plus `GITHUB_TOKEN` and any integration variables).
3. Deploy. Vercel runs the `vercel-build` script, which applies pending migrations to Turso (`npm run db:migrate`) before `next build`, so new tables and columns are created on every deploy. To migrate by hand, run `npm run db:migrate` with the same two variables in `.env.local` (or the shell).
4. Optional: copy existing local data with `sqlite3 data/commit-watch.sqlite .dump > dump.sql` and `turso db shell commit-watch < dump.sql` (into an empty database, instead of step 3).

When `TURSO_DATABASE_URL` is set, the app and `npm run db:migrate` use Turso; otherwise they use the local file at `DATABASE_PATH`.

## Run with Docker

Docker Compose builds and starts the production app, applies database migrations on startup, and stores SQLite in a named Docker volume so it survives container restarts and rebuilds. SQLite is embedded in the app, so it does not need its own database container.

With GitHub CLI authenticated (`gh auth login -h github.com` once if needed), run:

```bash
GITHUB_TOKEN="$(gh auth token)" docker compose up --build
```

To run without a token (public repositories only), use `docker compose up --build`. Open [http://localhost:3000](http://localhost:3000). Stop the app with `docker compose down`; the database volume remains available the next time you start it.

Compose can also read `GITHUB_TOKEN` and optional integration variables such as `RESEND_API_KEY` from the shell environment or a local `.env` file. The token is passed only to the server container and is never baked into the image.

## Optional integrations

Public repositories work without a GitHub token. To raise GitHub's API rate limit, set `GITHUB_TOKEN` in `.env.local` to a token that can read public repositories. The token stays on the server and is never sent to the browser.

For email delivery, set `RESEND_API_KEY`, `EMAIL_FROM`, and optionally `APP_BASE_URL` in `.env.local`. Imported repositories use the latest GitHub commit `.patch` endpoint to discover an owner email, shown on the Repositories page. Weekly alert delivery remains disabled until an alert address is saved in Settings; manual owner reminders are available when the repository owner has no commit in the latest report window.

## Development commands

- `npm run dev`: start the local app
- `npm run db:migrate`: create or update the local SQLite schema
- `npm run db:generate`: generate a Drizzle migration after changing the schema
- `npm run typecheck`: check TypeScript
- `npm run lint`: run ESLint
- `npm test`: run unit tests
- `npm run build`: build the production app
- `npm start`: serve the production build on `127.0.0.1:3000`

After changing the schema, generate a migration, then run `npm run db:migrate`. Keep the local `data/` directory private and do not commit its database files.
