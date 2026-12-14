import type { Score } from "./types";

/** Points awarded when a player makes no prediction. */
export const MISSED_PREDICTION_POINTS = 5;

/** The ghost "1–1 bot" always predicts 1–1. */
export const BOT_PREDICTION: Score = { home: 1, away: 1 };

/**
 * Points are Bad: |pred home − actual home| + |pred away − actual away|.
 * Exact score = 0, no prediction = 5.
 */
export function pabPoints(prediction: Score | null, result: Score): number {
  if (prediction === null) return MISSED_PREDICTION_POINTS;
  return Math.abs(prediction.home - result.home) + Math.abs(prediction.away - result.away);
}

export interface PabWeek {
  week: number;
  /** null when the week is void (no points for anyone). */
  result: Score | null;
  predictions: Record<string, Score | null | undefined>;
}

export interface PabStanding {
  player: string;
  total: number;
  rank: number;
  gapToLeader: number;
}

/** Totals per player across scored weeks; void weeks score nothing. */
export function pabTotals(
  players: readonly string[],
  weeks: readonly PabWeek[],
): Record<string, number> {
  const totals: Record<string, number> = Object.fromEntries(players.map((p) => [p, 0]));
  for (const w of weeks) {
    if (!w.result) continue;
    for (const p of players) {
      totals[p] += pabPoints(w.predictions[p] ?? null, w.result);
    }
  }
  return totals;
}

export function botTotal(weeks: readonly PabWeek[]): number {
  return weeks.reduce((sum, w) => (w.result ? sum + pabPoints(BOT_PREDICTION, w.result) : sum), 0);
}

/** Lowest total wins. Ties share a position (Q5 default). */
export function pabStandings(totals: Record<string, number>): PabStanding[] {
  const sorted = Object.entries(totals).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const leader = sorted[0]?.[1] ?? 0;
  return sorted.map(([player, total]) => ({
    player,
    total,
    rank: 1 + sorted.filter(([, t]) => t < total).length,
    gapToLeader: total - leader,
  }));
}

export interface PabWeekRow {
  name: string;
  /** null = no prediction. */
  prediction: Score | null;
  points: number;
  isBot: boolean;
}

/**
 * One past week, laid out for the history list: every player's prediction and
 * points (lowest first), with the 1–1 bot slotted in by its points.
 */
export function pabWeekRows(
  players: readonly { name: string; prediction: Score | null }[],
  result: Score,
): PabWeekRow[] {
  const rows: PabWeekRow[] = players.map((p) => ({
    name: p.name,
    prediction: p.prediction,
    points: pabPoints(p.prediction, result),
    isBot: false,
  }));
  rows.push({
    name: "The 1–1 bot",
    prediction: BOT_PREDICTION,
    points: pabPoints(BOT_PREDICTION, result),
    isBot: true,
  });
  return rows.sort(
    (a, b) =>
      a.points - b.points || Number(a.isBot) - Number(b.isBot) || a.name.localeCompare(b.name),
  );
}
