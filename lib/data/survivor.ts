import "server-only";
import { cache } from "react";
import { createClient } from "../supabase/server";
import { getSeason } from "./league";

export interface SurvivorPick {
  id: number;
  matchweekId: number;
  clubId: number;
  fixtureId: number;
  outcome: "win" | "draw" | "loss" | "void" | null;
}

export interface SurvivorRow {
  entryId: number;
  playerId: string;
  name: string;
  clubsLeft: number;
  ticked: number;
  rank: number;
}

export const getMySurvivorEntry = cache(async (playerId: string) => {
  const season = await getSeason();
  if (!season) return null;
  const db = await createClient();
  const { data } = await db
    .from("survivor_entries")
    .select("id")
    .eq("season_id", season.id)
    .eq("player_id", playerId)
    .maybeSingle();
  return (data as { id: number } | null)?.id ?? null;
});

/** Picks visible to the caller: their own, plus others' once that pick's game kicks off (RLS). */
export const getSurvivorPicks = cache(async (): Promise<(SurvivorPick & { entryId: number })[]> => {
  const db = await createClient();
  const { data } = await db.from("survivor_picks").select("id, entry_id, matchweek_id, club_id, fixture_id, outcome");
  type Row = { id: number; entry_id: number; matchweek_id: number; club_id: number; fixture_id: number; outcome: SurvivorPick["outcome"] };
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id, entryId: r.entry_id, matchweekId: r.matchweek_id, clubId: r.club_id, fixtureId: r.fixture_id, outcome: r.outcome,
  }));
});

export const getSurvivorStandings = cache(async (): Promise<SurvivorRow[]> => {
  const season = await getSeason();
  if (!season) return [];
  const db = await createClient();
  const { data } = await db
    .from("survivor_standings")
    .select("entry_id, player_id, display_name, clubs_left, clubs_ticked, rank")
    .eq("season_id", season.id)
    .order("rank")
    .order("display_name");
  type Row = { entry_id: number; player_id: string; display_name: string; clubs_left: number; clubs_ticked: number; rank: number };
  return ((data ?? []) as Row[]).map((r) => ({
    entryId: r.entry_id, playerId: r.player_id, name: r.display_name,
    clubsLeft: r.clubs_left, ticked: r.clubs_ticked, rank: Number(r.rank),
  }));
});
