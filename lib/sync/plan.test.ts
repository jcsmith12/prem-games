import { describe, expect, it } from "vitest";
import { CLUB_CODES } from "../clubs";
import { mapTeams } from "../football-data/club-map";
import type { ApiMatch } from "../football-data/types";
import { formatKickoff, LEAGUE_ZONES } from "../time";
import mw15 from "./__fixtures__/mw15-matches.json";
import teams from "./__fixtures__/teams-2026.json";
import {
  activeMatchday,
  firstKickoffs,
  matchweekStatus,
  planFixtures,
  planPabWeekStatus,
  planSurvivorOutcomes,
  type FixtureRow,
} from "./plan";

const matches = mw15.matches as ApiMatch[];
const { mapped, unmapped } = mapTeams(teams.teams);
// Use our club code's index as a fake DB id.
const clubId = new Map(mapped.map((m) => [m.apiTeamId, CLUB_CODES.indexOf(m.code) + 1]));
const ctx = {
  clubIdForApiTeam: (id: number) => clubId.get(id),
  matchweekIdFor: (d: number) => d * 10,
};
const code = (id: number) => CLUB_CODES[id - 1];

function apply(
  existing: FixtureRow[],
  writes: ReturnType<typeof planFixtures>["writes"],
): FixtureRow[] {
  const byApi = new Map(existing.map((f) => [f.api_match_id, f]));
  let next = existing.length + 1;
  for (const w of writes) {
    const cur = byApi.get(w.api_match_id);
    byApi.set(w.api_match_id, { ...(cur ?? { id: next++, result_overridden: false }), ...w });
  }
  return [...byApi.values()];
}

describe("club mapping", () => {
  it("maps all 20 API team names to our codes (Forest included)", () => {
    expect(unmapped).toEqual([]);
    expect(new Set(mapped.map((m) => m.code))).toEqual(new Set(CLUB_CODES));
    expect(mapped.find((m) => m.apiName === "Nottingham Forest FC")?.code).toBe("NFO");
  });
});

describe("MW15 sync", () => {
  const first = planFixtures(matches, [], ctx);
  const rows = apply([], first.writes);

  it("produces the verified MW15 fixture list", () => {
    expect(first.problems).toEqual([]);
    const list = rows.map(
      (f) =>
        `${code(f.home_club_id)}-${code(f.away_club_id)} ${formatKickoff(new Date(f.kickoff), LEAGUE_ZONES.UK)}`,
    );
    expect(list).toEqual([
      "FUL-BRE 3:00pm",
      "IPS-NEW 3:00pm",
      "LIV-LEE 3:00pm",
      "MCI-CHE 5:30pm",
      "ARS-BOU 2:00pm",
      "BHA-EVE 2:00pm",
      "SUN-NFO 2:00pm",
      "COV-AVL 4:30pm",
      "CRY-MUN 7:00pm",
      "HUL-TOT 8:00pm",
    ]);
    expect(firstKickoffs(matches).get(15)).toBe("2026-12-12T15:00:00Z");
  });

  it("re-running the sync makes no changes", () => {
    expect(planFixtures(matches, rows, ctx).writes).toEqual([]);
  });

  it("records a final score and only that change", () => {
    const finished = matches.map((m) =>
      m.id === matches[8].id
        ? { ...m, status: "FINISHED" as const, score: { fullTime: { home: 0, away: 2 } } }
        : m,
    );
    const plan = planFixtures(finished, rows, ctx);
    expect(plan.writes).toHaveLength(1);
    expect(plan.writes[0]).toMatchObject({ status: "FINISHED", home_goals: 0, away_goals: 2 });
  });

  it("carries the live score while a game is in play, without scoring it", () => {
    const live = matches.map((m) =>
      m.id === matches[8].id
        ? { ...m, status: "IN_PLAY" as const, score: { fullTime: { home: 1, away: 0 } } }
        : m,
    );
    const plan = planFixtures(live, rows, ctx);
    expect(plan.writes).toHaveLength(1);
    expect(plan.writes[0]).toMatchObject({ status: "IN_PLAY", home_goals: 1, away_goals: 0 });
    const fixture = { ...rows[8], ...plan.writes[0], id: rows[8].id };
    expect(
      planSurvivorOutcomes(
        [{ id: 1, club_id: fixture.home_club_id, fixture_id: fixture.id, outcome: null }],
        new Map([[fixture.id, fixture]]),
      ),
    ).toEqual([]);
  });

  it("never overwrites an admin-overridden result", () => {
    const overridden = rows.map((f, i) =>
      i === 0 ? { ...f, result_overridden: true, home_goals: 9 } : f,
    );
    const changed = matches.map((m, i) =>
      i === 0
        ? { ...m, status: "FINISHED" as const, score: { fullTime: { home: 1, away: 0 } } }
        : m,
    );
    const plan = planFixtures(changed, overridden, ctx);
    expect(plan.writes).toEqual([]);
    expect(plan.skippedOverridden).toEqual([overridden[0].id]);
  });

  it("reports matches it can't map instead of guessing", () => {
    const odd = [{ ...matches[0], homeTeam: { id: 999, name: "Fleetwood Mac FC" } }];
    expect(planFixtures(odd, [], ctx).problems[0]).toMatch(/Fleetwood Mac/);
  });
});

describe("matchweek windows", () => {
  const fx = matches.map((m) => ({ kickoff: m.utcDate, status: m.status, matchday: 15 }));
  it("is active from first kickoff to 3 h after the last", () => {
    expect(activeMatchday(fx, new Date("2026-12-12T14:59:00Z"))).toBeNull();
    expect(activeMatchday(fx, new Date("2026-12-13T09:00:00Z"))).toBe(15);
    expect(activeMatchday(fx, new Date("2026-12-14T22:59:00Z"))).toBe(15);
    expect(activeMatchday(fx, new Date("2026-12-14T23:01:00Z"))).toBeNull();
  });
  it("status: upcoming → open 4 days out → locked at first kickoff → complete", () => {
    const k = "2026-12-12T15:00:00Z";
    const timed = [{ status: "TIMED" }];
    expect(matchweekStatus(k, timed, new Date("2026-12-07T00:00:00Z"))).toBe("upcoming");
    expect(matchweekStatus(k, timed, new Date("2026-12-09T00:00:00Z"))).toBe("open");
    expect(matchweekStatus(k, timed, new Date("2026-12-12T15:00:00Z"))).toBe("locked");
    expect(matchweekStatus(k, [{ status: "FINISHED" }, { status: "POSTPONED" }], new Date())).toBe(
      "complete",
    );
  });
});

describe("scoring hooks", () => {
  const f = (o: Partial<FixtureRow>): FixtureRow => ({
    id: 1,
    api_match_id: 1,
    matchweek_id: 1,
    home_club_id: 100,
    away_club_id: 200,
    kickoff: "2026-12-13T19:00:00Z",
    status: "FINISHED",
    home_goals: 0,
    away_goals: 2,
    result_overridden: false,
    ...o,
  });

  it("Survivor: win / loss / void for postponed, idempotent", () => {
    const fixtures = new Map([
      [1, f({})],
      [2, f({ id: 2, status: "POSTPONED", home_goals: null, away_goals: null })],
    ]);
    const picks = [
      { id: 1, club_id: 200, fixture_id: 1, outcome: null },
      { id: 2, club_id: 100, fixture_id: 1, outcome: null },
      { id: 3, club_id: 100, fixture_id: 2, outcome: null },
      { id: 4, club_id: 200, fixture_id: 1, outcome: "win" as const },
    ];
    expect(planSurvivorOutcomes(picks, fixtures)).toEqual([
      { id: 1, outcome: "win" },
      { id: 2, outcome: "loss" },
      { id: 3, outcome: "void" },
    ]);
  });

  it("Points are Bad: locks at kickoff, scores at full time", () => {
    const fixtures = new Map([
      [1, f({})],
      [2, f({ id: 2, status: "IN_PLAY", home_goals: null, away_goals: null })],
    ]);
    const weeks = [
      { id: 10, matchweek_id: 1, fixture_id: 1, status: "locked" },
      { id: 11, matchweek_id: 1, fixture_id: 2, status: "open" },
      { id: 12, matchweek_id: 1, fixture_id: 1, status: "scored" },
      { id: 13, matchweek_id: 1, fixture_id: null, status: "awaiting_choice" },
    ];
    expect(planPabWeekStatus(weeks, fixtures, new Date("2026-12-13T20:00:00Z"))).toEqual([
      { id: 10, status: "scored" },
      { id: 11, status: "locked" },
    ]);
  });

  it("Points are Bad: no game chosen goes void once the matchweek is over", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    const waiting = { id: 20, matchweek_id: 1, fixture_id: null, status: "awaiting_choice" };
    const plan = (weeks: (typeof waiting)[], ...fx: Partial<FixtureRow>[]) =>
      planPabWeekStatus(weeks, new Map(fx.map((o, i) => [i + 1, f({ id: i + 1, ...o })])), now);
    const voided = [{ id: 20, status: "void" }];

    expect(plan([waiting], {}, {})).toEqual(voided);
    expect(plan([waiting], {}, { status: "POSTPONED" })).toEqual(voided);
    // Another matchweek still to play doesn't hold it up.
    expect(plan([waiting], {}, { matchweek_id: 2, status: "TIMED" })).toEqual(voided);
    // Games left, nothing played, or no fixtures at all: keep waiting.
    expect(plan([waiting], {}, { status: "IN_PLAY" })).toEqual([]);
    expect(plan([waiting], {}, { status: "TIMED" })).toEqual([]);
    expect(plan([waiting], { status: "POSTPONED" })).toEqual([]);
    expect(plan([waiting], { matchweek_id: 2 })).toEqual([]);
    expect(plan([{ ...waiting, status: "void" }], {})).toEqual([]);
  });
});
