/** The parts of football-data.org v4 responses we use. */
export type ApiMatchStatus =
  | "SCHEDULED"
  | "TIMED"
  | "IN_PLAY"
  | "PAUSED"
  | "FINISHED"
  | "SUSPENDED"
  | "POSTPONED"
  | "CANCELLED"
  | "AWARDED";

export interface ApiTeamRef {
  id: number;
  name: string;
  shortName?: string;
  tla?: string;
}

export interface ApiMatch {
  id: number;
  utcDate: string;
  status: ApiMatchStatus;
  matchday: number | null;
  lastUpdated?: string;
  homeTeam: ApiTeamRef;
  awayTeam: ApiTeamRef;
  score: { fullTime: { home: number | null; away: number | null } };
}

export interface ApiMatchesResponse {
  matches: ApiMatch[];
}

export interface ApiTeamsResponse {
  teams: ApiTeamRef[];
}
