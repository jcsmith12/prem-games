import { CLUB_CODES, type ClubCode } from "../clubs";
import type { Outcome, Score } from "./types";

/** Outcome of a Survivor pick for a finished fixture. */
export function survivorOutcome(
  pickedIsHome: boolean,
  result: Score | null,
  postponed = false,
): Outcome {
  if (postponed || !result) return "void";
  const mine = pickedIsHome ? result.home : result.away;
  const theirs = pickedIsHome ? result.away : result.home;
  if (mine > theirs) return "win";
  if (mine === theirs) return "draw";
  return "loss";
}

export interface ScoredPick {
  club: ClubCode;
  outcome: Outcome | null;
}

/** Clubs ticked off = distinct clubs that have won for the player. */
export function tickedClubs(picks: readonly ScoredPick[]): Set<ClubCode> {
  return new Set(picks.filter((p) => p.outcome === "win").map((p) => p.club));
}

/** Clubs still on the player's list. Derived, never stored. */
export function clubsLeft(picks: readonly ScoredPick[]): ClubCode[] {
  const ticked = tickedClubs(picks);
  return CLUB_CODES.filter((c) => !ticked.has(c));
}

/**
 * A club can be picked if it hasn't won for the player yet (Q1: re-picks of
 * clubs that drew or lost are allowed).
 */
export function canPick(club: ClubCode, picks: readonly ScoredPick[]): boolean {
  return !tickedClubs(picks).has(club);
}

export interface SurvivorStanding {
  player: string;
  left: number;
  rank: number;
}

/** Fewest clubs left wins. Ties share a position (Q5 default). */
export function survivorStandings(leftByPlayer: Record<string, number>): SurvivorStanding[] {
  const sorted = Object.entries(leftByPlayer).sort(
    (a, b) => a[1] - b[1] || a[0].localeCompare(b[0]),
  );
  return sorted.map(([player, left]) => ({
    player,
    left,
    rank: 1 + sorted.filter(([, l]) => l < left).length,
  }));
}
