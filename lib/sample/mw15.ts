import type { ClubCode } from "../clubs";

export interface SampleFixture {
  home: ClubCode;
  away: ClubCode;
  /** UTC ISO string. UK is on GMT in December, so UK time = UTC. */
  kickoff: string;
}

/**
 * Matchweek 15, 2026-27 (verified list from docs/BUILD_GUIDE.md §5).
 * Placeholder data for the Fixtures screen until the football-data.org sync
 * (WP3) is in place.
 */
export const MW15_FIXTURES: SampleFixture[] = [
  { home: "FUL", away: "BRE", kickoff: "2026-12-12T15:00:00Z" },
  { home: "IPS", away: "NEW", kickoff: "2026-12-12T15:00:00Z" },
  { home: "LIV", away: "LEE", kickoff: "2026-12-12T15:00:00Z" },
  { home: "MCI", away: "CHE", kickoff: "2026-12-12T17:30:00Z" },
  { home: "ARS", away: "BOU", kickoff: "2026-12-13T14:00:00Z" },
  { home: "BHA", away: "EVE", kickoff: "2026-12-13T14:00:00Z" },
  { home: "SUN", away: "NFO", kickoff: "2026-12-13T14:00:00Z" },
  { home: "COV", away: "AVL", kickoff: "2026-12-13T16:30:00Z" },
  { home: "CRY", away: "MUN", kickoff: "2026-12-13T19:00:00Z" },
  { home: "HUL", away: "TOT", kickoff: "2026-12-14T20:00:00Z" },
];
