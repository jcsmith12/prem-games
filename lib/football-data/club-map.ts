import type { ClubCode } from "../clubs";
import type { ApiTeamRef } from "./types";

/**
 * Our codes by normalised API team name. Mapped by name once, then stored as
 * clubs.api_team_id; we never trust the API's own short codes (Forest!).
 */
const NAMES: Record<string, ClubCode> = {
  arsenal: "ARS",
  "aston villa": "AVL",
  "brighton and hove albion": "BHA",
  bournemouth: "BOU",
  brentford: "BRE",
  chelsea: "CHE",
  "coventry city": "COV",
  "crystal palace": "CRY",
  everton: "EVE",
  fulham: "FUL",
  "hull city": "HUL",
  "ipswich town": "IPS",
  "leeds united": "LEE",
  liverpool: "LIV",
  "manchester city": "MCI",
  "manchester united": "MUN",
  "newcastle united": "NEW",
  "nottingham forest": "NFO",
  sunderland: "SUN",
  "tottenham hotspur": "TOT",
};

export function normaliseTeamName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(a?fc)\b/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function codeForTeam(team: ApiTeamRef): ClubCode | null {
  return NAMES[normaliseTeamName(team.name)] ?? null;
}

/** Maps every team or reports the ones it couldn't, so a human can check. */
export function mapTeams(teams: readonly ApiTeamRef[]): {
  mapped: { code: ClubCode; apiTeamId: number; apiName: string }[];
  unmapped: ApiTeamRef[];
} {
  const mapped: { code: ClubCode; apiTeamId: number; apiName: string }[] = [];
  const unmapped: ApiTeamRef[] = [];
  for (const t of teams) {
    const code = codeForTeam(t);
    if (code) mapped.push({ code, apiTeamId: t.id, apiName: t.name });
    else unmapped.push(t);
  }
  return { mapped, unmapped };
}
