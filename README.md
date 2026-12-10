# Prem Games

The office Premier League games, **Prem Survivor** and **Points are Bad**, as one mobile-first web app, replacing the Excel sheets.

The spec is [`docs/BUILD_GUIDE.md`](docs/BUILD_GUIDE.md): game rules, data model, UI spec (Floodlight) and the work packages. Design mock-ups are in [`docs/design/`](docs/design/), and the 2026-27 season so far is in [`data/seed-2026-27.json`](data/seed-2026-27.json).

## Stack

Next.js (App Router) + TypeScript, Tailwind CSS v4, Supabase (Postgres, RLS, magic-link auth), football-data.org v4, Vitest + Playwright, pnpm. Hosting: Vercel.

## Local setup

```bash
corepack enable          # or install pnpm 10
pnpm install
cp .env.example .env.local   # fill in values (not needed for the current scaffold)
pnpm dev                 # http://localhost:3000
```

## Scripts

| Command                                              | What it does                                                                                       |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                           | Dev server                                                                                         |
| `pnpm lint` / `pnpm typecheck` / `pnpm format:check` | Static checks (all run in CI)                                                                      |
| `pnpm test`                                          | Unit tests (scoring, rotation, time zones) incl. reconciliation against the 2026-27 seed           |
| `pnpm test:e2e`                                      | Playwright smoke tests at mobile and desktop sizes (`pnpm exec playwright install chromium` first) |

## Layout

```
app/(games)/        Survivor, Points are Bad, Fixtures screens inside the shared AppShell
components/         AppShell, TabBar, Floodlight UI primitives
lib/clubs.ts        Club codes, names, colours
lib/scoring/        Pure scoring + chooser rotation (unit-tested; used by cron and admin)
lib/time.ts         Kickoff formatting in PT / UK
lib/supabase/       Browser and server Supabase clients
lib/sample/         MW15 sample fixtures until the data sync (WP3) lands
```

## Status

- [x] **WP1 Scaffold**: app, CI, tests, env template, Supabase helpers
- [x] Scoring, rotation and time-zone logic, checked against every recorded week of the 2026-27 sheet
- [x] Floodlight theme, AppShell, Fixtures screen (sample MW15 data)
- [ ] WP2 Schema + RLS + auth · WP3 Data sync · WP4 Import · WP5 UI kit · WP6 Survivor · WP7 Points are Bad · WP8 Admin · WP9 Deploy
