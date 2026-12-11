import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FootballDataClient } from "../football-data/client";
import { runSync, type SyncReport } from "./run";

/** An API client that returns nothing, so a sync pass only re-derives from the database. */
const offline: FootballDataClient = {
  seasonMatches: async () => ({ matches: [] }),
  matchdayMatches: async () => ({ matches: [] }),
  teams: async () => ({ teams: [] }),
};

/**
 * Recompute matchweek statuses, Survivor outcomes and Points are Bad week
 * statuses from the fixtures as stored (including admin overrides), without
 * calling football-data.org.
 */
export function rescore(db: SupabaseClient, now = new Date()): Promise<SyncReport> {
  return runSync(db, offline, "auto", now);
}
