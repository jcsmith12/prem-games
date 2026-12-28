import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chooserForWeek } from "../scoring/rotation";
import { mapTeams } from "../football-data/club-map";
import type { FootballDataClient } from "../football-data/client";
import type { ApiMatch } from "../football-data/types";
import {
  activeMatchday,
  firstKickoffs,
  matchweekStatus,
  planFixtures,
  planPabWeekStatus,
  planSurvivorOutcomes,
  type FixtureRow,
  type MatchweekRow,
  type PabWeekRow,
  type PickRow,
} from "./plan";

export type SyncScope = "full" | "auto";

export interface SyncReport {
  scope: SyncScope;
  polledMatchday: number | null;
  apiCalls: number;
  fixturesWritten: number;
  overriddenSkipped: number;
  matchweeksUpdated: number;
  picksScored: number;
  pabWeeksUpdated: number;
  pabWeeksCreated: number;
  problems: string[];
}

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

/**
 * One sync pass. "full" refreshes the whole season (daily); "auto" polls the
 * matchweek in play, if any, and otherwise only updates statuses (every 5 min).
 * Idempotent: a second run with the same API data writes nothing.
 */
export async function runSync(
  db: SupabaseClient,
  api: FootballDataClient,
  scope: SyncScope,
  now = new Date(),
): Promise<SyncReport> {
  const report: SyncReport = {
    scope,
    polledMatchday: null,
    apiCalls: 0,
    fixturesWritten: 0,
    overriddenSkipped: 0,
    matchweeksUpdated: 0,
    picksScored: 0,
    pabWeeksUpdated: 0,
    pabWeeksCreated: 0,
    problems: [],
  };

  const season = must(
    await db.from("seasons").select("id, api_season_year").eq("is_current", true).single(),
    "current season",
  ) as { id: number; api_season_year: number };

  // ── Clubs: map API team ids by name, once; report anything odd.
  const clubs = must(await db.from("clubs").select("id, code, api_team_id"), "clubs") as {
    id: number;
    code: string;
    api_team_id: number | null;
  }[];
  if (scope === "full" || clubs.some((c) => c.api_team_id == null)) {
    const { teams } = await api.teams(season.api_season_year);
    report.apiCalls++;
    const { mapped, unmapped } = mapTeams(teams);
    for (const t of unmapped) report.problems.push(`API team not mapped: ${t.name} (${t.id})`);
    for (const m of mapped) {
      const club = clubs.find((c) => c.code === m.code);
      if (!club) continue;
      if (club.api_team_id == null) {
        must(
          await db.from("clubs").update({ api_team_id: m.apiTeamId }).eq("id", club.id),
          "map club",
        );
        club.api_team_id = m.apiTeamId;
      } else if (club.api_team_id !== m.apiTeamId) {
        report.problems.push(
          `${m.code} is mapped to API team ${club.api_team_id} but the API name matches ${m.apiTeamId}`,
        );
      }
    }
  }
  const clubIdByApi = new Map(
    clubs.filter((c) => c.api_team_id != null).map((c) => [c.api_team_id!, c.id]),
  );

  let matchweeks = must(
    await db
      .from("matchweeks")
      .select("id, number, first_kickoff, status")
      .eq("season_id", season.id),
    "matchweeks",
  ) as MatchweekRow[];
  const loadFixtures = async () =>
    must(
      await db
        .from("fixtures")
        .select(
          "id, api_match_id, matchweek_id, home_club_id, away_club_id, kickoff, status, home_goals, away_goals, result_overridden",
        )
        .in(
          "matchweek_id",
          matchweeks.map((m) => m.id),
        ),
      "fixtures",
    ) as FixtureRow[];
  let fixtures = matchweeks.length ? await loadFixtures() : [];

  // ── Which matches to ask the API for.
  let matches: ApiMatch[] | null = null;
  if (scope === "full" || matchweeks.length === 0) {
    matches = (await api.seasonMatches(season.api_season_year)).matches;
    report.apiCalls++;
  } else {
    const numberById = new Map(matchweeks.map((m) => [m.id, m.number]));
    const md = activeMatchday(
      fixtures.map((f) => ({ ...f, matchday: numberById.get(f.matchweek_id)! })),
      now,
    );
    report.polledMatchday = md;
    if (md != null) {
      matches = (await api.matchdayMatches(season.api_season_year, md)).matches;
      report.apiCalls++;
    }
  }

  if (matches) {
    // Ensure a matchweek row per matchday, with its first kickoff.
    const kickoffs = firstKickoffs(matches);
    const days = new Set(matches.flatMap((m) => (m.matchday == null ? [] : [m.matchday])));
    for (const d of days) {
      const cur = matchweeks.find((m) => m.number === d);
      const fk = kickoffs.get(d) ?? null;
      if (!cur) {
        must(
          await db
            .from("matchweeks")
            .insert({ season_id: season.id, number: d, first_kickoff: fk }),
          "add matchweek",
        );
      } else if (fk && (!cur.first_kickoff || Date.parse(cur.first_kickoff) !== Date.parse(fk))) {
        must(
          await db.from("matchweeks").update({ first_kickoff: fk }).eq("id", cur.id),
          "matchweek kickoff",
        );
        report.matchweeksUpdated++;
      }
    }
    matchweeks = must(
      await db
        .from("matchweeks")
        .select("id, number, first_kickoff, status")
        .eq("season_id", season.id),
      "matchweeks",
    ) as MatchweekRow[];
    const mwIdByNumber = new Map(matchweeks.map((m) => [m.number, m.id]));

    const plan = planFixtures(matches, fixtures, {
      clubIdForApiTeam: (id) => clubIdByApi.get(id),
      matchweekIdFor: (d) => mwIdByNumber.get(d),
    });
    report.problems.push(...plan.problems);
    report.overriddenSkipped = plan.skippedOverridden.length;
    if (plan.writes.length) {
      const stamped = plan.writes.map((w) => ({ ...w, updated_at: now.toISOString() }));
      must(
        await db.from("fixtures").upsert(stamped, { onConflict: "api_match_id" }),
        "upsert fixtures",
      );
      report.fixturesWritten = plan.writes.length;
    }
    fixtures = await loadFixtures();
  }

  // ── Matchweek statuses.
  for (const mw of matchweeks) {
    const status = matchweekStatus(
      mw.first_kickoff,
      fixtures.filter((f) => f.matchweek_id === mw.id),
      now,
    );
    if (status !== mw.status) {
      must(await db.from("matchweeks").update({ status }).eq("id", mw.id), "matchweek status");
      mw.status = status;
      report.matchweeksUpdated++;
    }
  }

  // ── Scoring (idempotent).
  const fixtureById = new Map(fixtures.map((f) => [f.id, f]));
  const picks = must(
    await db
      .from("survivor_picks")
      .select("id, club_id, fixture_id, outcome, matchweek_id, locked_at")
      .in(
        "fixture_id",
        fixtures.map((f) => f.id),
      ),
    "survivor picks",
  ) as (PickRow & { matchweek_id: number; locked_at: string | null })[];
  for (const u of planSurvivorOutcomes(picks, fixtureById)) {
    must(
      await db.from("survivor_picks").update({ outcome: u.outcome }).eq("id", u.id),
      "score pick",
    );
    report.picksScored++;
  }
  // Each pick locks at its own game's kickoff (Q4).
  const toLock = picks
    .filter((p) => {
      const ko = fixtureById.get(p.fixture_id)?.kickoff;
      return p.locked_at == null && ko != null && now.getTime() >= Date.parse(ko);
    })
    .map((p) => p.id);
  if (toLock.length) {
    must(
      await db.from("survivor_picks").update({ locked_at: now.toISOString() }).in("id", toLock),
      "lock picks",
    );
  }

  const weeks = must(
    await db
      .from("pab_weeks")
      .select("id, fixture_id, status, week_number, matchweek_id")
      .eq("season_id", season.id),
    "pab weeks",
  ) as (PabWeekRow & { week_number: number })[];
  for (const u of planPabWeekStatus(weeks, fixtureById, now)) {
    if (u.status === "void") {
      // Only if there's still no game: the admin may have set one since we read it.
      const voided = must(
        await db
          .from("pab_weeks")
          .update({ status: "void" })
          .eq("id", u.id)
          .eq("status", "awaiting_choice")
          .is("fixture_id", null)
          .select("week_number"),
        "void pab week",
      ) as { week_number: number }[];
      if (!voided.length) continue;
      must(
        await db.from("audit_log").insert({
          action: "pab.auto_void",
          target: `Week ${voided[0].week_number}: no game chosen`,
          before: { status: "awaiting_choice" },
          after: { status: "void" },
        }),
        "audit auto void",
      );
      report.pabWeeksUpdated++;
      continue;
    }
    must(await db.from("pab_weeks").update({ status: u.status }).eq("id", u.id), "pab week status");
    report.pabWeeksUpdated++;
  }

  // ── Create the Points are Bad week for each open matchweek, chooser by rotation.
  const entries = must(
    await db
      .from("pab_entries")
      .select("id, rotation_order")
      .eq("season_id", season.id)
      .order("rotation_order"),
    "pab entries",
  ) as { id: number; rotation_order: number }[];
  if (entries.length) {
    const order = entries.map((e) => String(e.id));
    for (const mw of matchweeks.filter((m) => m.status === "open")) {
      if (weeks.some((w) => w.week_number === mw.number)) continue;
      const chooser = Number(chooserForWeek(order, mw.number));
      must(
        await db.from("pab_weeks").insert({
          season_id: season.id,
          week_number: mw.number,
          matchweek_id: mw.id,
          chooser_entry_id: chooser,
        }),
        "add pab week",
      );
      report.pabWeeksCreated++;
    }
  }

  return report;
}
