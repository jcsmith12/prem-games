# Prem Games — Build Guide

The single source of truth for turning the office's two Premier League spreadsheet games, **Prem Survivor** and **Points are Bad**, into one web app. Read this whole file before starting any work package. If something here conflicts with a work package prompt, this file wins; if something is unclear, add it to _Open questions_ (section 11) rather than guessing silently.

Companion files in this project:

| File                                        | What it is                                                                                                                                                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude/seed-2026-27.json`                  | Clean export of the 2026-27 spreadsheets (players, picks, predictions, results, team codes). Used for the initial import and as golden test data.                      |
| `claude/design/floodlight-survivor.dc.html` | Approved Survivor screen (design source).                                                                                                                              |
| `claude/design/floodlight-points.dc.html`   | Approved Points are Bad screen (design source).                                                                                                                        |
| `claude/design/floodlight-fixtures.dc.html` | Approved Fixtures screen (design source).                                                                                                                              |
| Design canvas                               | https://claude.ai/artifact/S6yx2zPotHi8grbAMGrnNR — the chosen direction is **A · Floodlight** (the left-hand column). B and C are rejected alternatives; ignore them. |

The `.dc.html` files are design mock-ups in a templating format (`{{hole}}`, `<sc-for>`, `<sc-if>`, a `renderVals()` class). Treat them as the visual and behavioural spec. Do not ship them or try to run their runtime; rebuild the screens as real components.

---

## 1. The games (rules are the source of truth)

### 1.1 Prem Survivor

- League season = one Premier League season (20 clubs). Every player starts with all 20 clubs "left".
- Each **matchweek**, each player picks **one club to win** its match that matchweek.
- **Win** → that club is ticked off the player's list. **Draw or loss** → nothing changes; the club stays on the list and can be picked again later.
- **Re-picking (decided):** a club that hasn't won for you yet can be picked again in any later week, as often as you like. Once it wins for you it is ticked off and can't be picked again (ticked clubs are disabled in the UI).
- No pick in a matchweek = nothing happens for that player.
- **Winner:** fewest clubs left at the end of the season. Ties: see Q5.
- Current standings (MW15 in progress): James 12 left, Andrew 14, Jace 14, Rio 15, Payton 16, Kai 17, Dustin 19.

### 1.2 Points are Bad

- Each week, **one player (the chooser)** picks **one fixture** from that matchweek.
- Every player predicts the exact score of that fixture.
- **Weekly points = |predicted home − actual home| + |predicted away − actual away|.** Exact score = 0. Example: predict 2–0, ends 1–1 → 1 + 1 = 2.
- **No prediction = 5 points.** (Confirmed: every missed entry in the sheet scores 5.)
- **Winner:** lowest total at the end of the season.
- **Chooser order (decided): fixed rotation**, as the league already plays it: Andrew → Kai → James → Payton → Rio → Jace → repeat. (The old written rule about "most points last week" is retired.) The admin can override the chooser for a single week.
- **Void weeks:** weeks 10 and 12 are `tbd` with no fixture, meaning they didn't happen. Admin must be able to void a week (no points for anyone) and move the chooser rotation on (or not; see Q3).
- **No game chosen (decided 2026-12-28):** if the chooser never picks and all of the matchweek's games finish, the week goes void by itself and the rotation moves on. The admin can bring it back by choosing one of that week's finished games in Admin > Points are Bad, then entering predictions under Picks.
- **"1–1 bot":** the sheet tracks a ghost entry that predicts 1–1 every week (currently 26, ahead of every human). Show it in standings as a non-ranked ghost row. It is fun and people like it.
- Predictions are hidden from others until the fixture kicks off, then revealed.
- Current standings after week 14: Jace 27, James 29, Payton 36, Andrew 37, Rio 40, Kai 49 (bot 26).

### 1.3 Who plays

- Survivor 2026-27: Andrew, Dustin, Jace, James, Kai, Payton, Rio.
- Points are Bad 2026-27: James, Payton, Rio, Jace, Andrew, Kai.
- The two games have separate rosters. A person can be in one, the other or both.

---

## 2. Product scope

**MVP (build this first):**

1. Sign in, join the league.
2. Fixtures screen for the current matchweek (real data, kickoff times in the viewer's time zone, PT/UK toggle).
3. Survivor: pick a club, lock in, see the table and everyone's clubs left.
4. Points are Bad: chooser selects the fixture; everyone submits a score; results are scored automatically; table with the 1–1 bot.
5. Automatic fixture and result sync from a football data API.
6. Admin tools: fix a result, void a week, enter or edit a pick on someone's behalf, manage players.
7. Import of the 2026-27 season so far from `seed-2026-27.json`, so the app takes over mid-season with the correct standings.

**Phase 2:** Microsoft Teams notifications to the league's "Football" chat (section 7), pick history pages, season archive, profile avatars.

**Out of scope:** money, betting odds, live in-play scores, native mobile apps (it is a mobile-first web app / PWA).

---

## 3. Recommended stack

Chosen for low cost (free tiers cover a league of ~10 people), little ops work, and good agent tooling. A subagent may propose a change, but only in writing, before building.

| Concern         | Choice                                                                            |
| --------------- | --------------------------------------------------------------------------------- |
| App             | **Next.js (App Router) + TypeScript**, React Server Components where natural      |
| Styling         | **Tailwind CSS** with the Floodlight tokens from section 6 as theme values        |
| Database + auth | **Supabase** (Postgres, Row Level Security, email magic-link auth)                |
| Scheduled jobs  | Vercel Cron hitting protected API routes (or Supabase `pg_cron` + Edge Functions) |
| Hosting         | **Vercel** (preview deploy per branch, production on `main`)                      |
| Football data   | **football-data.org v4** API, free tier (see section 5)                           |
| Tests           | Vitest for logic, Playwright for key flows                                        |
| Package manager | pnpm                                                                              |

Secrets (`FOOTBALL_DATA_TOKEN`, Supabase keys, `CRON_SECRET`, `TEAMS_WEBHOOK_URL`) live in environment variables only. Never commit them, and never put them in this document.

---

## 4. Data model

Postgres. All times are stored as `timestamptz` (UTC). Names in `snake_case`.

```
players         id uuid pk, display_name text unique, email text unique, auth_user_id uuid null,
                is_admin bool default false, created_at
seasons         id pk, label text ('2026-27'), api_season_year int, is_current bool
clubs           id pk, code text unique ('ARS'), name text, short_name text, color text,
                api_team_id int unique            -- map by API id, not by name
matchweeks      id pk, season_id fk, number int, first_kickoff timestamptz, status text
                ('upcoming'|'open'|'locked'|'complete'), unique(season_id, number)
fixtures        id pk, matchweek_id fk, api_match_id int unique, home_club_id fk, away_club_id fk,
                kickoff timestamptz, status text ('SCHEDULED'|'TIMED'|'IN_PLAY'|'PAUSED'|'FINISHED'|'POSTPONED'|...),
                home_goals int null, away_goals int null, result_overridden bool default false,
                updated_at

-- Survivor
survivor_entries   id pk, season_id fk, player_id fk, unique(season_id, player_id)
survivor_picks     id pk, entry_id fk, matchweek_id fk, club_id fk, fixture_id fk,
                   locked_at timestamptz null, outcome text null ('win'|'draw'|'loss'|'void'),
                   entered_by player_id null,  -- set when an admin enters it
                   unique(entry_id, matchweek_id)
-- "clubs left" is derived: 20 minus distinct clubs with outcome='win'. Expose as a view, never store it.

-- Points are Bad
pab_entries        id pk, season_id fk, player_id fk, rotation_order int, unique(season_id, player_id)
pab_weeks          id pk, season_id fk, week_number int, matchweek_id fk null, chooser_entry_id fk,
                   fixture_id fk null, status text ('awaiting_choice'|'open'|'locked'|'scored'|'void'),
                   unique(season_id, week_number)
pab_predictions    id pk, week_id fk, entry_id fk, home_goals int, away_goals int,
                   submitted_at, updated_at, entered_by player_id null, unique(week_id, entry_id)
-- weekly points are derived: a view joining predictions to fixture results; a missing prediction = 5.

audit_log          id pk, actor_player_id, action text, target text, before jsonb, after jsonb, at timestamptz
```

**Row Level Security rules (must hold):**

- Any signed-in league member can read clubs, fixtures, matchweeks, standings views and other players' Survivor picks **after** they lock.
- A player can read **other players'** PaB predictions only once that week's fixture has kicked off.
- A player can insert/update only their own pick or prediction, and only before it locks. The lock is checked in the database (policy or trigger), not just in the UI.
- Admins bypass the lock via server-side actions that also write to `audit_log`.

**Lock rules (defaults; see Q4):**

- Survivor pick locks at **its own club's kickoff** (Q4, decided 2026-12-12). Until a club's game starts you can pick it or switch to it; once your picked club's game starts, the pick is fixed. Others' picks are revealed game by game at kickoff.
- PaB predictions lock at **the chosen fixture's kickoff**.
- The PaB chooser must choose before a deadline (default: 24 h before the matchweek's first kickoff); if they miss it, the admin chooses.

---

## 5. Fixtures and results data

- **Provider:** football-data.org API v4 (`https://api.football-data.org/v4/`), header `X-Auth-Token: $FOOTBALL_DATA_TOKEN`, competition code `PL`. The free tier covers the Premier League with a limit of about 10 requests per minute, and its scores are delayed. That is fine for us: we only need final scores.
- **Key calls:** `GET /v4/competitions/PL/matches?season=2026` for the whole season (one call), `GET /v4/competitions/PL/matches?matchday=15` for one matchweek, `GET /v4/competitions/PL/teams?season=2026` to build the `clubs` table with `api_team_id`.
- **Sync job (`/api/cron/sync-fixtures`):**
  - Daily at 03:00 UTC: refresh all season fixtures, to catch rescheduled kickoffs and postponements.
  - Every 15 minutes, between the first kickoff of the current matchweek and 3 hours after its last kickoff: refresh that matchweek's matches.
  - Upsert by `api_match_id`. Never overwrite a fixture where `result_overridden = true`.
  - After a match goes `FINISHED`, run scoring (section 5.1). Scoring must be idempotent: running it twice gives the same result.
- **Postponed match:** Survivor pick on it → `outcome='void'`, and the player may re-pick another remaining club in the same matchweek if any un-kicked-off fixtures remain (Q6). PaB week on it → admin decides: void the week, or let the chooser re-choose.
- **Club mapping:** the seed uses our own 3-letter codes (`ARS, AVL, BHA, BOU, BRE, CHE, COV, CRY, EVE, FUL, HUL, IPS, LEE, LIV, MCI, MUN, NEW, NFO, SUN, TOT`). Map these to API team ids once, by name, and check the mapping by hand. Do not assume the API's own short codes match ours (Forest in particular).
- **Verified fixture example for tests:** MW15 2026-27 = Sat 12 Dec: Fulham v Brentford, Ipswich v Newcastle, Liverpool v Leeds (15:00 UK), Man City v Chelsea (17:30); Sun 13 Dec: Arsenal v Bournemouth, Brighton v Everton, Sunderland v Forest (14:00), Coventry v Aston Villa (16:30), Palace v Man United (19:00); Mon 14 Dec: Hull v Spurs (20:00).

### 5.1 Scoring

- Survivor: finished fixture → each locked pick on it gets `win` if the picked club scored more, `draw` if level, else `loss`.
- PaB: when the week's fixture is `FINISHED`, the week becomes `scored`; points come from the view.
- Put all scoring in a pure TypeScript module (`lib/scoring/`) with unit tests, called by both the cron job and admin "re-score" actions.

---

## 6. UI spec — Floodlight

Mobile-first, max content width 480 px, centred on desktop. Dark theme only for MVP.

**Tokens**

| Token        | Value                                            | Use                                                                                   |
| ------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `bg`         | `#0B0F14`                                        | page                                                                                  |
| `surface`    | `#141B23`                                        | cards, tab bar                                                                        |
| `surface-2`  | `#1C2631`                                        | avatar, stepper buttons, disabled buttons                                             |
| `line`       | `#233040`                                        | borders, dividers                                                                     |
| `text`       | `#E8EEF4`                                        | body                                                                                  |
| `muted`      | `#8A9BAE`                                        | labels, secondary                                                                     |
| `faint`      | `#5E6E80`                                        | struck-through / used clubs, "v"                                                      |
| `accent`     | `#C6F432`                                        | lime: primary actions, active tab, your row, your Survivor pick (text on lime = `bg`) |
| `info`       | `#5AB8FF`                                        | Points are Bad fixture highlight                                                      |
| Display font | Barlow Condensed 700/800, uppercase for headings |                                                                                       |
| Body font    | Inter 400–700                                    |                                                                                       |
| Radius       | 12 px buttons, 14–20 px cards, 999 px pills      |                                                                                       |

Club colour dots use each club's primary colour (see the `C`/`TEAMS` maps in the design files). Never use club crests or logos (trademark).

**Global layout:** top bar (wordmark "PREM**GAMES**", avatar) → 3-segment tab bar **Survivor | Points are Bad | Fixtures** → screen content. Tap targets ≥ 44 px. All text must meet WCAG AA contrast.

**Survivor screen** (`floodlight-survivor.dc.html`)

- Hero card: big "teams left" number / 20, rank pill ("1st of 7"), matchweek, lock time, and a 20-segment progress bar (ticked = lime).
- "Pick a winner": the matchweek's fixtures grouped by day, kickoff time above each row, two club buttons per row. Ticked clubs are struck through and disabled; the selected club is lime. Header link "Full schedule" → Fixtures.
- Table: rank, name, bar (clubs ticked), clubs left; your row in lime.
- Sticky bottom bar: "Your pick: Brentford to beat Fulham · 7:00am" and a Lock in / Locked ✓ button. Changing your pick before the lock is allowed.

**Points are Bad screen** (`floodlight-points.dc.html`)

- Fixture card: "Week 15 · Your pick" (or "· Payton's pick"), count of entries in, club names, giant score digits with up/down steppers (0–9), verdict line ("United win by 1"), kickoff line, and a Submit / Saved ✓ button.
- If you are the chooser and haven't chosen yet, the card is replaced by a fixture chooser listing the matchweek's fixtures.
- Entry chips: who's in (lime dot) and who's waiting. Predictions stay hidden until kickoff; after kickoff the chips show each person's score.
- Last-week card: result, your prediction, points earned.
- Table: rank, name, gap to leader, total; the 1–1 bot as an italic ghost row; footer explaining the scoring.

**Fixtures screen** (`floodlight-fixtures.dc.html`)

- "Matchweek 15" heading, date range, PT/UK toggle (default = the browser's time zone; PT for this league).
- Fixtures grouped by day; each card shows time, zone, both clubs with colour dots, a lime "Survivor" tag on your Survivor pick's fixture and a blue "Points" tag on the PaB fixture.
- Footnote: kickoffs can move for TV.
- Phase 2: after full time, show the score on each card.

**States every screen must handle:** loading (skeletons), empty (no matchweek open), locked, error with retry, and not-a-member-of-this-game.

---

## 7. Notifications — Microsoft Teams "Football" chat (phase 2)

**Decided:** notifications go to the league's existing Microsoft Teams group chat, called **"Football"**. No email. Personal phone push was added later (2026-12-14), see §7a.

**How the app posts:** through a Teams **Workflows** webhook. Do **not** build on the old Office 365 connector "Incoming Webhook": Microsoft has retired it in favour of Workflows.

- Setup (done once by the owner, in Teams): open the Football chat → ⋯ → **Workflows** → the template **"Send webhook alerts to a chat"** → pick the Football chat → copy the HTTPS URL it gives you. The workflow posts as the Workflows "Flow bot".
- The URL is a secret: store it as `TEAMS_WEBHOOK_URL` in the environment. Anyone holding it can post into the chat.
- The app sends `POST` requests with a JSON body that wraps an **Adaptive Card** (`{"type":"message","attachments":[{"contentType":"application/vnd.microsoft.card.adaptive","content":{…card…}}]}`). Keep cards simple (TextBlock, FactSet, one `Action.OpenUrl` button into the app); check the exact payload against Microsoft's current docs and a real test post before building more.
- If posting fails: retry with backoff (3 attempts), log the failure, and show it on `/admin`. A failed notification must never block scoring or locking.

**Messages (each sent once at most; tracked in a `notifications_sent` table keyed by type + game + week):**

| When                                                                       | Message                                                                                                                      |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Matchweek opens (after the fixture sync, ~4 days before the first kickoff) | "MW15 is open" + first kickoff time (PT) + button "Make your picks"                                                          |
| PaB chooser hasn't chosen, 48 h before the deadline                        | "@ Points are Bad: it's **James's** pick this week" (plain name; no @mentions in MVP)                                        |
| PaB fixture chosen                                                         | "Week 15 game: Palace v Man United, Sun 11:00am PT. Get your scores in."                                                     |
| 2 h before each lock                                                       | "Locks in 2 hours. Still to pick: Kai, Dustin" (Survivor) / "Still to predict: Andrew, Kai" (PaB); skip if nobody is missing |
| PaB lock (kickoff)                                                         | Everyone's predictions revealed                                                                                              |
| Results scored                                                             | Survivor: who ticked a club off this week + top 3 clubs-left. PaB: result, each person's points, top 3 + the 1–1 bot         |

**Admin controls:** turn each message type on or off, a "Send test message" button, and the last 20 sends with their status.

### 7a. Phone push notifications (added 2026-12-14)

Web push (VAPID) to each player's devices, alongside the Teams chat. iPhones need the home-screen app (iOS 16.4+). Each player turns it on per device on **/settings** and chooses kinds; no row in `push_preferences` means the default:

| Kind        | Default | When                                                                       |
| ----------- | ------- | -------------------------------------------------------------------------- |
| `reminders` | on      | 2 h before the Survivor / PaB lock, only if you haven't picked / predicted |
| `chooser`   | on      | Your turn to choose the PaB game (last 48 h before the matchweek)          |
| `results`   | on      | Your Survivor club's result and clubs left; your PaB points and place      |
| `goals`     | off     | Each new score in your Survivor club's game or the PaB game, while it's on |
| `news`      | off     | The Teams open / chosen / reveal / results messages, as pushes             |

Sent from the 5-minute cron after the Teams messages; `push_sent (player_id, key)` makes each one go out once at most. Devices that the push service reports gone (404/410) are deleted.

---

## 8. Import of the current season

`claude/seed-2026-27.json` contains:

- `teams`: our 20 club codes.
- `points_are_bad`: players, `totals_recorded`, `benchmark_1_1_total`, and `weeks[]`, each with chooser, `home`/`away` club codes (and the raw text from the sheet), the final score, each player's prediction and `points_recorded` (`"tbd"` = not played).
- `survivor.players{name}`: `teams_left_recorded`, `remaining` (club codes still left according to the sheet) and `picks[]` (matchweek, raw text, club code; `null` code = unreadable, e.g. "Fleetwood mac").

Import rules:

- Survivor outcomes are not stored in the sheet (only green/red cell colours, which are lost). Derive each pick's outcome from the API's result for that club's fixture in that matchweek. The import is only correct if, for every player, the clubs with a `win` equal the 20 clubs minus their `remaining` list, and the count equals `teams_left_recorded`. List every mismatch; expect a few where the sheet differs from the real result, and ask the owner which one stands. Unreadable picks (`team: null`, e.g. Dustin's "Fleetwood mac" in MW9) count as no pick.
- PaB: the import is only correct if every player's derived total equals `totals_recorded` (James 29, Payton 36, Rio 40, Jace 27, Andrew 37, Kai 49), the bot total equals 26, and weeks 10 and 12 are `void`.
- Week 13's home side was written "(Jason) Bournemouth" in the sheet: it is Bournemouth (`BOU`), already fixed in the seed.
- Write the import as a re-runnable script (`scripts/import-2026-27.ts`) that refuses to run against a database that already has picks, unless given `--force`.

---

## 9. Work packages for subagents

Run them in this order; the arrows show dependencies. Each package ends with a PR into `main` that passes CI, plus a short note in the PR description covering any deviation from this guide.

```
WP1 Scaffold ─┬─> WP2 Schema+RLS ─┬─> WP3 Data sync ─┐
              │                   ├─> WP4 Import ────┤
              └─> WP5 UI kit ─────┴──────────────────┴─> WP6 Survivor ─┐
                                                       WP7 Points ─────┼─> WP9 Deploy
                                                       WP8 Admin ──────┘
              (phase 2) WP10 Notifications
```

### Rules for every subagent

1. Read this whole guide and the design files for your screen before writing code.
2. Stay inside your package. If you need something from another package that doesn't exist yet, stub it behind an interface and say so in the PR.
3. TypeScript strict mode, no `any` in domain code. Domain logic (scoring, locks, rotation) lives in `lib/` as pure functions with unit tests.
4. Locks and permissions are enforced on the server and in the database, never only in the UI.
5. Times: store UTC and display in the viewer's time zone. Test around the UK/US daylight-saving changes (late March, late Oct / early Nov).
6. No secrets in code, logs or PRs. No club crests or league logos.
7. Accessible: real `<button>`/`<a>`/`<label>`, visible focus, AA contrast, `aria-label` on icon-only buttons.
8. Definition of done: lint + typecheck + tests green, and screens checked at 375 px and 1280 px wide, with screenshots in the PR.
9. Don't change the rules in section 1. If you find a rule gap, add it to section 11 in your PR description and choose the conservative default.

### WP1 — Scaffold

**Goal:** an empty app deployed to a Vercel preview. **Deliver:** Next.js + TS + Tailwind + pnpm, ESLint/Prettier, Vitest, Playwright, GitHub Actions CI (lint, typecheck, test), `.env.example`, a Supabase client helper, a README with local setup. **Accept:** `pnpm dev` runs, CI is green, the preview URL loads.

### WP2 — Schema, RLS, auth

**Goal:** section 4 as SQL migrations. **Deliver:** migrations, RLS policies, lock triggers, the derived views (`survivor_standings`, `pab_week_points`, `pab_standings` including the bot), email magic-link sign-in, a "join league" flow restricted to an allow-list of emails, and an `is_admin` check. **Exactly one admin: the league owner** (set `is_admin` on their player row in the setup script; there is no UI to grant admin). **Accept:** SQL tests prove that a player cannot edit after the lock, cannot read others' PaB predictions before kickoff, and cannot write another player's rows.

### WP3 — Fixture and result sync

**Goal:** section 5. **Deliver:** the API client with rate limiting and retry, club mapping seed, the `sync-fixtures` cron route protected by `CRON_SECRET`, idempotent scoring hooks, and handling of postponements. **Accept:** recorded-API-response tests for MW15 match the fixture list in section 5; re-running a sync makes no changes; a postponed match is handled per section 5.

### WP4 — Season import

**Goal:** section 8. **Deliver:** `scripts/import-2026-27.ts` + tests. **Accept:** every reconciliation check in section 8 passes; any mismatch is printed per player and the import aborts.

### WP5 — UI kit (Floodlight)

**Goal:** section 6 tokens and shared components. **Deliver:** Tailwind theme, fonts, `AppShell` (top bar + tab bar), `Card`, `Button` (primary / disabled / locked), `ClubDot`, `ClubButton` (default / selected / used), `ScoreStepper`, `Pill`, `StandingsTable`, `StickyActionBar`, `TimeZoneToggle`, skeleton states, and a `/dev/kit` page showing them all. **Accept:** visual parity with the design files at 390 px wide.

### WP6 — Survivor feature

**Deliver:** the Survivor screen wired to real data; pick / change / lock server actions; table; lock countdown; picks revealed after lock. **Accept:** Playwright: pick a club → lock → reload shows locked; a ticked club cannot be picked; a club that drew or lost for you in an earlier week **can** be picked again; after the lock the API rejects changes.

### WP7 — Points are Bad feature

**Deliver:** chooser flow, prediction stepper + submit, reveal after kickoff, last-week card, table with the bot, rotation logic with override. **Accept:** unit tests for scoring (including the "no prediction = 5" rule and void weeks); Playwright: the chooser picks a fixture → another user predicts → after the fixture finishes, the standings update.

### WP8 — Admin

**Deliver:** `/admin` (admins only): edit or override a result, re-score, void a PaB week, set or replace the chooser, enter a pick or prediction for a player, manage the rosters for each game, and view the audit log. **Accept:** every admin write creates an `audit_log` row; non-admins get 403.

### WP9 — Fixtures screen, PWA, production deploy

**Deliver:** the Fixtures screen; PWA manifest + icons (generic, no crests); production env vars; cron schedules; a custom domain if the user supplies one; a runbook in the README (rotating the API token, fixing a result, starting a new season). **Accept:** the production URL works on iOS Safari and Android Chrome and can be added to the home screen.

### WP10 — Teams notifications (phase 2)

**Goal:** section 7. **Deliver:** `lib/notify/teams.ts` (card builders + sender with retry), the `notifications_sent` table, scheduled triggers wired into the cron jobs, and the admin toggles, test button and send log. **Accept:** unit tests snapshot each card's JSON; a real test post appears in the Football chat (owner confirms); running the cron twice doesn't double-post.

### Prompt template for launching a subagent

> You are building **WP\<n\> — \<title\>** for the Prem Games web app. First read the project doc `claude/BUILD_GUIDE.md` in full, then the design file(s) it names for your package, and `claude/seed-2026-27.json` if your package touches data. Work only within WP\<n\>'s scope as described in section 9, follow "Rules for every subagent", and finish with a PR that meets the package's acceptance criteria. Put any rule gaps or deviations in the PR description under "Open questions". Repo: \<repo URL\>. Branch: `wp<n>-<slug>`.

---

## 10. Golden test data

- PaB weekly points must reproduce the sheet exactly; e.g. week 3 (Chelsea 1–2 Arsenal): James 1–3 → 1, Jace 1–2 → 0, Kai 3–2 → 2 (the second figure in each pair is points).
- PaB week 14 (Spurs 1–1 Arsenal): James 1–1 → 0, Jace 1–2 → 1, Payton 3–1 → 2; Rio, Andrew and Kai made no prediction → 5 each.
- Survivor: James's remaining clubs = BRE, CHE, COV, CRY, EVE, FUL, IPS, LEE, MUN, NEW, NFO, SUN (12).
- Time zones: Palace v Man United, 13 Dec 2026, 19:00 UK = 11:00 PT; Hull v Spurs, 14 Dec 2026, 20:00 UK = 12:00 PT.

---

## 11. Decisions and open questions

**Decided by the owner (10 Dec 2026):**

- **Q1 Survivor re-picks:** a club that hasn't won for you can be picked again in later weeks; once it wins it's ticked off for good.
- **Q2 PaB chooser:** fixed rotation, as played so far.
- **Q7 Notifications:** the Microsoft Teams "Football" group chat (section 7).
- **Q9 Admins:** the owner is the only admin for now.

**Still open (build with the default; don't block on these):**

- **Q3** When a PaB week is void, does the rotation move on to the next person, or does the same chooser go again? Default: **moves on** (the sheet's rotation continued through weeks 10 and 12).
- **Q4** Survivor lock. **Decided 2026-12-12: each club's own kickoff** (not the matchweek's first kickoff).
- **Q5** Tie-breaks at season end, for both games. Default: shared position.
- **Q6** Survivor pick on a postponed match: re-pick or lost week? Default: **re-pick if fixtures remain**.
- **Q8** Can people join mid-season, and if so with what starting score?
- **Q10** Domain name and where the GitHub repo should live.
- **Q11** Historic repeat picks: James picked Brighton in MW3 and MW6, and Aston Villa in MW9 and MW13; both are ticked now. Under the Q1 rule, a club can only be picked again if it hadn't already won. The import (section 8) must show which of each pair actually won, so the owner can confirm these were allowed (e.g. the first pick lost).
