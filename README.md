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

## Database and sign-in (Supabase)

1. Create a Supabase project (free plan is fine) and copy its URL and anon key into `.env.local` / Vercel env vars.
2. Apply `supabase/migrations/*.sql` then `supabase/seed.sql`, either with the Supabase CLI (`supabase link` then `supabase db push`) or by pasting them into the SQL editor in order.
3. Auth → URL configuration: set the Site URL to the app's URL and add `<app url>/auth/confirm` as a redirect URL.
4. Add the league. The `players` table is the allow-list: only these emails can join.

```sql
insert into players (display_name, email, is_admin) values
  ('James', 'owner@example.com', true),   -- the one admin (league owner)
  ('Andrew', 'andrew@example.com', false);
-- then entries for each game, e.g.
insert into survivor_entries (season_id, player_id)
  select s.id, p.id from seasons s, players p where s.is_current and p.display_name = 'Andrew';
insert into pab_entries (season_id, player_id, rotation_order)
  select s.id, p.id, 1 from seasons s, players p where s.is_current and p.display_name = 'Andrew';
```

Players sign in with an emailed magic link; the first sign-in links their account to their row (`claim_player()`). Anyone else who signs in sees "Not on the list yet".

**Security model.** Row Level Security and triggers enforce the rules in the database, not just the UI: players only write their own picks/predictions, and only before the lock; other players' Survivor picks are hidden until the matchweek locks and PaB predictions until kickoff; emails are not readable by members. Admin and cron writes run server-side with the service role key, which bypasses these checks, and must write `audit_log`. `supabase/tests/rls.test.ts` proves each rule.

Without Supabase env vars the app runs in a read-only **demo mode** on sample data (used by local dev and the CI smoke tests).

## Layout

```
app/(games)/        Survivor, Points are Bad, Fixtures screens inside the shared AppShell
components/         AppShell, TabBar, Floodlight UI primitives
lib/clubs.ts        Club codes, names, colours
lib/scoring/        Pure scoring + chooser rotation (unit-tested; used by cron and admin)
lib/time.ts         Kickoff formatting in PT / UK
lib/supabase/       Browser, server and proxy (session refresh) Supabase clients
lib/auth.ts         Current player / membership check
supabase/           SQL migrations, seed, and database security tests
lib/sample/         MW15 sample fixtures until the data sync (WP3) lands
```

## Status

- [x] **WP1 Scaffold**: app, CI, tests, env template, Supabase helpers
- [x] Scoring, rotation and time-zone logic, checked against every recorded week of the 2026-27 sheet
- [x] Floodlight theme, AppShell, Fixtures screen (sample MW15 data)
- [x] **WP2 Schema + RLS + auth**: migrations, lock triggers, standings views, magic-link sign-in, allow-list join
- [ ] WP3 Data sync · WP4 Import · WP5 UI kit · WP6 Survivor · WP7 Points are Bad · WP8 Admin · WP9 Deploy
