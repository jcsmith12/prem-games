import "server-only";
import { cache } from "react";
import { isClubCode, type ClubCode } from "../clubs";
import { createClient } from "../supabase/server";

export interface Club {
  id: number;
  code: ClubCode;
  name: string;
  shortName: string;
  color: string;
}

export interface Fixture {
  id: number;
  matchweekId: number;
  kickoff: string;
  status: string;
  homeGoals: number | null;
  awayGoals: number | null;
  home: Club;
  away: Club;
}

export interface Matchweek {
  id: number;
  number: number;
  firstKickoff: string | null;
  status: "upcoming" | "open" | "locked" | "complete";
}

type ClubRow = { id: number; code: string; name: string; short_name: string; color: string };
const toClub = (c: ClubRow): Club => ({
  id: c.id,
  code: isClubCode(c.code) ? c.code : ("ARS" as ClubCode),
  name: c.name,
  shortName: c.short_name,
  color: c.color,
});

export const getSeason = cache(async () => {
  const db = await createClient();
  const { data } = await db.from("seasons").select("id, label").eq("is_current", true).maybeSingle();
  return data as { id: number; label: string } | null;
});

/**
 * The matchweek people are playing now: the first one not yet complete.
 * Filters on the current season in the same query (no season lookup first).
 */
export const getCurrentMatchweek = cache(async (): Promise<Matchweek | null> => {
  const db = await createClient();
  const { data } = await db
    .from("matchweeks")
    .select("id, number, first_kickoff, status, seasons!inner(is_current)")
    .eq("seasons.is_current", true)
    .order("number");
  const rows = (data ?? []) as unknown as { id: number; number: number; first_kickoff: string | null; status: Matchweek["status"] }[];
  const row = rows.find((m) => m.status !== "complete") ?? rows.at(-1);
  return row ? { id: row.id, number: row.number, firstKickoff: row.first_kickoff, status: row.status } : null;
});

const FIXTURE_COLUMNS =
  "id, matchweek_id, kickoff, status, home_goals, away_goals, home:clubs!fixtures_home_club_id_fkey(id, code, name, short_name, color), away:clubs!fixtures_away_club_id_fkey(id, code, name, short_name, color)";
type FixtureRow = {
  id: number; matchweek_id: number; kickoff: string; status: string;
  home_goals: number | null; away_goals: number | null; home: ClubRow; away: ClubRow;
};
const toFixture = (r: FixtureRow): Fixture => ({
  id: r.id,
  matchweekId: r.matchweek_id,
  kickoff: r.kickoff,
  status: r.status,
  homeGoals: r.home_goals,
  awayGoals: r.away_goals,
  home: toClub(r.home),
  away: toClub(r.away),
});

export const getFixtures = cache(async (matchweekId: number): Promise<Fixture[]> => {
  const db = await createClient();
  const { data } = await db
    .from("fixtures")
    .select(FIXTURE_COLUMNS)
    .eq("matchweek_id", matchweekId)
    .order("kickoff")
    .order("id");
  return ((data ?? []) as unknown as FixtureRow[]).map(toFixture);
});

export const getFixtureById = cache(async (id: number): Promise<Fixture | null> => {
  const db = await createClient();
  const { data } = await db.from("fixtures").select(FIXTURE_COLUMNS).eq("id", id).maybeSingle();
  return data ? toFixture(data as unknown as FixtureRow) : null;
});

export const getFixturesByIds = cache(async (ids: readonly number[]): Promise<Fixture[]> => {
  if (!ids.length) return [];
  const db = await createClient();
  const { data } = await db.from("fixtures").select(FIXTURE_COLUMNS).in("id", [...ids]);
  return ((data ?? []) as unknown as FixtureRow[]).map(toFixture);
});

export const getClubs = cache(async (): Promise<Club[]> => {
  const db = await createClient();
  const { data } = await db.from("clubs").select("id, code, name, short_name, color").order("code");
  return ((data ?? []) as ClubRow[]).map(toClub);
});

export function hasKickedOff(iso: string | null, now = new Date()): boolean {
  return iso !== null && now.getTime() >= Date.parse(iso);
}
