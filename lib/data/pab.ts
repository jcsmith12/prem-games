import "server-only";
import { cache } from "react";
import { createClient } from "../supabase/server";
import { getFixturesByIds, getSeason, type Fixture } from "./league";

export interface PabWeek {
  id: number;
  weekNumber: number;
  matchweekId: number | null;
  chooserEntryId: number;
  chooserName: string;
  fixtureId: number | null;
  status: "awaiting_choice" | "open" | "locked" | "scored" | "void";
}

export interface PabEntry {
  id: number;
  playerId: string;
  name: string;
  rotationOrder: number;
}

export interface PabPrediction {
  entryId: number;
  home: number;
  away: number;
}

export interface PabStandingRow {
  entryId: number | null;
  name: string;
  total: number;
  isBot: boolean;
  rank: number | null;
  gap: number | null;
}

export const getPabEntries = cache(async (): Promise<PabEntry[]> => {
  const season = await getSeason();
  if (!season) return [];
  const db = await createClient();
  const { data } = await db
    .from("pab_entries")
    .select("id, player_id, rotation_order, players(display_name)")
    .eq("season_id", season.id)
    .order("rotation_order");
  type Row = { id: number; player_id: string; rotation_order: number; players: { display_name: string } };
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id, playerId: r.player_id, name: r.players.display_name, rotationOrder: r.rotation_order,
  }));
});

export const getPabWeeks = cache(async (): Promise<PabWeek[]> => {
  const season = await getSeason();
  if (!season) return [];
  const db = await createClient();
  const [entries, { data }] = await Promise.all([
    getPabEntries(),
    db
      .from("pab_weeks")
      .select("id, week_number, matchweek_id, chooser_entry_id, fixture_id, status")
      .eq("season_id", season.id)
      .order("week_number"),
  ]);
  type Row = { id: number; week_number: number; matchweek_id: number | null; chooser_entry_id: number; fixture_id: number | null; status: PabWeek["status"] };
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id, weekNumber: r.week_number, matchweekId: r.matchweek_id, chooserEntryId: r.chooser_entry_id,
    chooserName: entries.find((e) => e.id === r.chooser_entry_id)?.name ?? "?",
    fixtureId: r.fixture_id, status: r.status,
  }));
});

/** Predictions the caller can see: their own, plus everyone's after kickoff (RLS). */
export const getPredictions = cache(async (weekId: number): Promise<PabPrediction[]> => {
  const db = await createClient();
  const { data } = await db.from("pab_predictions").select("entry_id, home_goals, away_goals").eq("week_id", weekId);
  type Row = { entry_id: number; home_goals: number; away_goals: number };
  return ((data ?? []) as Row[]).map((r) => ({ entryId: r.entry_id, home: r.home_goals, away: r.away_goals }));
});

/** Who has submitted (not what), for the "2 of 6 in" chips. */
export const getSubmitted = cache(async (weekId: number): Promise<number[]> => {
  const db = await createClient();
  const { data } = await db.rpc("pab_submitted", { p_week_id: weekId });
  return ((data ?? []) as number[]).map(Number);
});

export const getPabStandings = cache(async (): Promise<PabStandingRow[]> => {
  const season = await getSeason();
  if (!season) return [];
  const db = await createClient();
  const { data } = await db
    .from("pab_standings")
    .select("entry_id, display_name, total, is_bot, rank, gap_to_leader")
    .eq("season_id", season.id);
  type Row = { entry_id: number | null; display_name: string; total: number; is_bot: boolean; rank: number | null; gap_to_leader: number | null };
  return ((data ?? []) as Row[])
    .map((r) => ({ entryId: r.entry_id, name: r.display_name, total: r.total, isBot: r.is_bot, rank: r.rank, gap: r.gap_to_leader }))
    .sort((a, b) => a.total - b.total || Number(a.isBot) - Number(b.isBot) || a.name.localeCompare(b.name));
});

export const getWeekPoints = cache(async (weekId: number, entryId: number): Promise<number | null> => {
  const db = await createClient();
  const { data } = await db.from("pab_week_points").select("points").eq("week_id", weekId).eq("entry_id", entryId).maybeSingle();
  return (data as { points: number } | null)?.points ?? null;
});

export interface PabHistoryWeek {
  id: number;
  weekNumber: number;
  chooserName: string;
  void: boolean;
  /** null if the game was never chosen or the fixture is missing. */
  fixture: Fixture | null;
  /** Every entry's prediction (null = none made). */
  predictions: { entryId: number; name: string; prediction: { home: number; away: number } | null }[];
}

/**
 * Finished weeks (scored or void), newest first, with the game and everyone's
 * predictions. RLS shows others' predictions once the game has kicked off,
 * which every finished week has.
 */
export const getPabHistory = cache(async (): Promise<PabHistoryWeek[]> => {
  const [entries, weeks] = await Promise.all([getPabEntries(), getPabWeeks()]);
  const done = weeks.filter((w) => w.status === "scored" || w.status === "void").reverse();
  if (!done.length) return [];
  const db = await createClient();
  const fixtureIds = done.flatMap((w) => (w.fixtureId ? [w.fixtureId] : []));
  const [fixtures, { data }] = await Promise.all([
    getFixturesByIds(fixtureIds),
    db
      .from("pab_predictions")
      .select("week_id, entry_id, home_goals, away_goals")
      .in("week_id", done.map((w) => w.id)),
  ]);
  type Row = { week_id: number; entry_id: number; home_goals: number; away_goals: number };
  const preds = (data ?? []) as Row[];
  return done.map((w) => ({
    id: w.id,
    weekNumber: w.weekNumber,
    chooserName: w.chooserName,
    void: w.status === "void",
    fixture: fixtures.find((f) => f.id === w.fixtureId) ?? null,
    predictions: entries.map((e) => {
      const p = preds.find((x) => x.week_id === w.id && x.entry_id === e.id);
      return {
        entryId: e.id,
        name: e.name,
        prediction: p ? { home: p.home_goals, away: p.away_goals } : null,
      };
    }),
  }));
});
