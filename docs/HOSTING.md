# Hosting options

Checked 10 Dec 2026. The app needs: a Next.js host, Postgres + auth (Supabase), and a scheduler that hits `/api/cron/sync-fixtures` daily and every 15 minutes during a matchweek (BUILD_GUIDE §5).

The catch: **Vercel's free Hobby plan only allows cron jobs once per day** (±59 min), so the 15-minute matchweek sync has to run somewhere else, or on Vercel Pro.

|                      | A. Vercel Hobby + Supabase Free (recommended)                                                                                       | B. Vercel Pro + Supabase Free   | C. Cloudflare Workers + Supabase Free                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------- |
| Cost                 | $0                                                                                                                                  | $20/month                       | $0                                                            |
| Scheduler            | Supabase `pg_cron` + `pg_net` calls the cron route every 15 min; Vercel daily cron for the 03:00 refresh                            | Vercel Cron, per-minute         | Cloudflare Cron Triggers                                      |
| Fits the build guide | Yes (guide lists `pg_cron` as the alternative)                                                                                      | Exactly as written              | Needs the OpenNext adapter; preview-per-branch is less smooth |
| Effort               | Low                                                                                                                                 | Lowest                          | Medium                                                        |
| Watch out for        | Hobby is meant for personal / non-commercial use; a free office game with no money involved is a reasonable fit, but it's your call | Paying $240/year for ~10 people | Some Next.js 16 features lag on OpenNext                      |

**Supabase Free** in all three: 500 MB database (we'll use a few MB), magic-link auth, 2 projects. A project pauses after ~7 days without database activity; the sync job keeps it awake in season, and it unpauses from the dashboard if it sleeps over the summer. Supabase Pro ($25/month) removes pausing if that ever matters.

**Recommendation: A.** Zero cost, matches the stack in the build guide, and upgrading to B later is a settings change, not a rewrite.

Sources: https://vercel.com/docs/cron-jobs/usage-and-pricing · https://vercel.com/docs/plans/hobby · https://supabase.com/docs/guides/platform/free-project-pausing · https://supabase.com/pricing · https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/
