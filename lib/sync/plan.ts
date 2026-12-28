/**
 * Pure planning for the fixture sync and scoring. The cron route loads rows,
 * calls these, and writes back only what they say changed, so running a sync
 * twice changes nothing the second time.
 */
import { survivorOutcome } from "../scoring/survivor";
import type { Outcome } from "../scoring/types";
import type { ApiMatch } from "../football-data/types";

export interface FixtureRow {
  id: number;
  api_match_id: number | null;
  matchweek_id: number;
  home_club_id: number;
  away_club_id: number;
  kickoff: string;
  status: string;
  home_goals: number | null;
  away_goals: number | null;
  result_overridden: boolean;
}

export type FixtureWrite = Omit<FixtureRow, "id" | "result_overridden">;

export interface MatchweekRow {
  id: number;
  number: number;
  first_kickoff: string | null;
  status: string;
}

const NOT_PLAYED = new Set(["POSTPONED", "CANCELLED", "SUSPENDED"]);
const LIVE = new Set(["IN_PLAY", "PAUSED"]);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** First kickoff per matchday, ignoring matches that aren't going ahead. */
export function firstKickoffs(matches: readonly ApiMatch[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const m of matches) {
    if (m.matchday == null || NOT_PLAYED.has(m.status)) continue;
    const cur = out.get(m.matchday);
    if (!cur || Date.parse(m.utcDate) < Date.parse(cur)) out.set(m.matchday, m.utcDate);
  }
  return out;
}

export interface FixturePlan {
  writes: FixtureWrite[];
  skippedOverridden: number[];
  problems: string[];
}

export function planFixtures(
  matches: readonly ApiMatch[],
  existing: readonly FixtureRow[],
  ctx: {
    clubIdForApiTeam: (apiTeamId: number) => number | undefined;
    matchweekIdFor: (matchday: number) => number | undefined;
  },
): FixturePlan {
  const byApiId = new Map(existing.map((f) => [f.api_match_id, f]));
  const plan: FixturePlan = { writes: [], skippedOverridden: [], problems: [] };

  for (const m of matches) {
    const home = ctx.clubIdForApiTeam(m.homeTeam.id);
    const away = ctx.clubIdForApiTeam(m.awayTeam.id);
    const mw = m.matchday == null ? undefined : ctx.matchweekIdFor(m.matchday);
    if (home === undefined || away === undefined || mw === undefined) {
      plan.problems.push(
        `match ${m.id} (${m.homeTeam.name} v ${m.awayTeam.name}, matchday ${m.matchday}) can't be mapped`,
      );
      continue;
    }
    // Live games carry the score so far; it only counts once FINISHED.
    const scored = m.status === "FINISHED" || LIVE.has(m.status);
    const write: FixtureWrite = {
      api_match_id: m.id,
      matchweek_id: mw,
      home_club_id: home,
      away_club_id: away,
      kickoff: new Date(m.utcDate).toISOString(),
      status: m.status,
      home_goals: scored ? m.score.fullTime.home : null,
      away_goals: scored ? m.score.fullTime.away : null,
    };
    const cur = byApiId.get(m.id);
    if (cur?.result_overridden) {
      plan.skippedOverridden.push(cur.id);
      continue;
    }
    if (cur && sameFixture(cur, write)) continue;
    plan.writes.push(write);
  }
  return plan;
}

function sameFixture(a: FixtureRow, b: FixtureWrite): boolean {
  return (
    a.matchweek_id === b.matchweek_id &&
    a.home_club_id === b.home_club_id &&
    a.away_club_id === b.away_club_id &&
    Date.parse(a.kickoff) === Date.parse(b.kickoff) &&
    a.status === b.status &&
    a.home_goals === b.home_goals &&
    a.away_goals === b.away_goals
  );
}

/** Matchweeks open ~4 days before their first kickoff (BUILD_GUIDE §7). */
export const OPEN_BEFORE_MS = 4 * DAY;

export function matchweekStatus(
  firstKickoff: string | null,
  fixtures: readonly Pick<FixtureRow, "status">[],
  now: Date,
): "upcoming" | "open" | "locked" | "complete" {
  if (
    fixtures.length > 0 &&
    fixtures.every((f) => f.status === "FINISHED" || NOT_PLAYED.has(f.status))
  ) {
    return "complete";
  }
  if (!firstKickoff) return "upcoming";
  const t = Date.parse(firstKickoff);
  if (now.getTime() >= t) return "locked";
  if (now.getTime() >= t - OPEN_BEFORE_MS) return "open";
  return "upcoming";
}

/**
 * The matchday to poll frequently, if any: from its first kickoff until
 * 3 hours after its last (BUILD_GUIDE §5).
 */
export function activeMatchday(
  fixtures: readonly (Pick<FixtureRow, "kickoff" | "status"> & { matchday: number })[],
  now: Date,
): number | null {
  const windows = new Map<number, [number, number]>();
  for (const f of fixtures) {
    if (NOT_PLAYED.has(f.status)) continue;
    const t = Date.parse(f.kickoff);
    const w = windows.get(f.matchday) ?? [Infinity, -Infinity];
    windows.set(f.matchday, [Math.min(w[0], t), Math.max(w[1], t)]);
  }
  const n = now.getTime();
  const live = [...windows].filter(([, [a, b]]) => n >= a && n <= b + 3 * HOUR).map(([d]) => d);
  return live.length ? Math.min(...live) : null;
}

export interface PickRow {
  id: number;
  club_id: number;
  fixture_id: number;
  outcome: Outcome | null;
}

/** Survivor outcomes for picks whose fixture finished or was called off. */
export function planSurvivorOutcomes(
  picks: readonly PickRow[],
  fixtures: ReadonlyMap<number, FixtureRow>,
): { id: number; outcome: Outcome }[] {
  const out: { id: number; outcome: Outcome }[] = [];
  for (const p of picks) {
    const f = fixtures.get(p.fixture_id);
    if (!f) continue;
    let outcome: Outcome | null = null;
    if (NOT_PLAYED.has(f.status)) outcome = "void";
    else if (f.status === "FINISHED" && f.home_goals != null && f.away_goals != null) {
      outcome = survivorOutcome(p.club_id === f.home_club_id, {
        home: f.home_goals,
        away: f.away_goals,
      });
    }
    if (outcome && outcome !== p.outcome) out.push({ id: p.id, outcome });
  }
  return out;
}

export interface PabWeekRow {
  id: number;
  matchweek_id: number | null;
  fixture_id: number | null;
  status: string;
}

/**
 * open → locked at kickoff; open/locked → scored once the fixture finishes.
 * A week whose chooser never picked a game goes void once its matchweek is
 * over (every game finished or called off, and at least one played).
 */
export function planPabWeekStatus(
  weeks: readonly PabWeekRow[],
  fixtures: ReadonlyMap<number, FixtureRow>,
  now: Date,
): { id: number; status: "locked" | "scored" | "void" }[] {
  const out: { id: number; status: "locked" | "scored" | "void" }[] = [];
  for (const w of weeks) {
    if (w.fixture_id == null && w.status === "awaiting_choice" && w.matchweek_id != null) {
      const games = [...fixtures.values()].filter((f) => f.matchweek_id === w.matchweek_id);
      const over = games.every((f) => f.status === "FINISHED" || NOT_PLAYED.has(f.status));
      if (over && games.some((f) => f.status === "FINISHED"))
        out.push({ id: w.id, status: "void" });
      continue;
    }
    if (w.fixture_id == null || (w.status !== "open" && w.status !== "locked")) continue;
    const f = fixtures.get(w.fixture_id);
    if (!f) continue;
    if (f.status === "FINISHED" && f.home_goals != null && f.away_goals != null) {
      out.push({ id: w.id, status: "scored" });
    } else if (w.status === "open" && now.getTime() >= Date.parse(f.kickoff)) {
      out.push({ id: w.id, status: "locked" });
    }
  }
  return out;
}
