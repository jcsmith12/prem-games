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

**Sign-in emails need your own SMTP.** Supabase's built-in mailer only sends to members of your Supabase team, 2 emails an hour. Under Authentication → Emails → SMTP settings, add a free sender; Gmail works for a league this size (`smtp.gmail.com`, port 465, your Gmail address as user, and a Google [app password](https://myaccount.google.com/apppasswords) as password).

**Magic link template.** Under Authentication → Emails → Templates → Magic Link, make the link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`. This signs people in even if they open the email on a different device or browser from the one they asked on (the default link only works in the same browser).

Players sign in with an emailed magic link; the first sign-in links their account to their row (`claim_player()`). Anyone else who signs in sees "Not on the list yet".

**Security model.** Row Level Security and triggers enforce the rules in the database, not just the UI: players only write their own picks/predictions, and only before the lock; other players' Survivor picks are hidden until the matchweek locks and PaB predictions until kickoff; emails are not readable by members. Admin and cron writes run server-side with the service role key, which bypasses these checks, and must write `audit_log`. `supabase/tests/rls.test.ts` proves each rule.

Without Supabase env vars the app runs in a read-only **demo mode** on sample data (used by local dev and the CI smoke tests).

## Fixtures and results sync

`/api/cron/sync-fixtures` pulls fixtures and final scores from football-data.org (free tier), upserts them by match id, then scores: Survivor picks become win / draw / loss (void if postponed), Points are Bad weeks lock at kickoff and become `scored` at full time, and the next Points are Bad week is created with its chooser from the rotation. Results an admin has overridden are never overwritten. Every step is idempotent.

It runs from **Supabase pg_cron** (Vercel's free plan only allows daily crons): every 5 minutes with `scope=auto` (polls the API only while a matchweek is in play) and daily at 03:00 UTC with `scope=full`. The bearer secret is generated inside Supabase Vault by `supabase/migrations/*_cron.sql`, so nobody copies it. After the first deploy, run once in the SQL editor:

```sql
select public.schedule_sync('https://<your-app>.vercel.app');
```

Needs `FOOTBALL_DATA_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY` in the app's env.

## Phone notifications (web push)

Each player turns notifications on per device from **Settings** (tap your initials), and picks which kinds they want: pick reminders, your turn to choose, your results, goals in your games, league news. On iPhone this only works from the home-screen app (iOS 16.4+): Share → Add to Home Screen, open it from there, then Settings → Turn on.

Pushes are planned in `lib/push/plan.ts` (pure, unit-tested) and sent by the same 5-minute cron call as the sync, with each (player, message) sent once at most (`push_sent`). Setup, once:

1. Run `supabase/migrations/20261214000001_push.sql` in the Supabase SQL editor.
2. Make a VAPID key pair (any web-push key generator, e.g. `npx web-push generate-vapid-keys`).
3. In Vercel add `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (optionally `VAPID_SUBJECT`, a `mailto:` or `https:` contact; defaults to the site URL), then redeploy. Changing the keys later turns everyone's devices off.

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
lib/football-data/  API client (rate limit + retry) and club-name mapping
lib/sync/           Pure sync/scoring planner (unit-tested) and the runner the cron route calls
lib/notify/         Teams chat messages: planner, cards, sender
lib/push/           Phone push notifications: kinds, planner, sender
public/sw.js        Service worker that shows pushes and opens the app on tap
lib/sample/         MW15 sample fixtures for demo mode
```

## Status

- [x] **WP1 Scaffold**: app, CI, tests, env template, Supabase helpers
- [x] Scoring, rotation and time-zone logic, checked against every recorded week of the 2026-27 sheet
- [x] Floodlight theme, AppShell, Fixtures screen (sample MW15 data)
- [x] **WP2 Schema + RLS + auth**: migrations, lock triggers, standings views, magic-link sign-in, allow-list join
- [x] **WP3 Data sync**: football-data.org client, idempotent sync + scoring, Supabase-scheduled
- [ ] WP4 Import · WP5 UI kit · WP6 Survivor · WP7 Points are Bad · WP8 Admin · WP9 Deploy
