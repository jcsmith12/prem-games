/** Our own 3-letter club codes for 2026-27 (see docs/BUILD_GUIDE.md §5). */
export const CLUB_CODES = [
  "ARS",
  "AVL",
  "BHA",
  "BOU",
  "BRE",
  "CHE",
  "COV",
  "CRY",
  "EVE",
  "FUL",
  "HUL",
  "IPS",
  "LEE",
  "LIV",
  "MCI",
  "MUN",
  "NEW",
  "NFO",
  "SUN",
  "TOT",
] as const;

export type ClubCode = (typeof CLUB_CODES)[number];

export interface Club {
  code: ClubCode;
  name: string;
  /** Primary colour for the club dot. Never use crests or logos. */
  color: string;
}

export const CLUBS: Record<ClubCode, Club> = {
  ARS: { code: "ARS", name: "Arsenal", color: "#EF0107" },
  AVL: { code: "AVL", name: "Aston Villa", color: "#95BFE5" },
  BHA: { code: "BHA", name: "Brighton", color: "#0057B8" },
  BOU: { code: "BOU", name: "Bournemouth", color: "#DA291C" },
  BRE: { code: "BRE", name: "Brentford", color: "#E30613" },
  CHE: { code: "CHE", name: "Chelsea", color: "#034694" },
  COV: { code: "COV", name: "Coventry", color: "#59CBE8" },
  CRY: { code: "CRY", name: "Crystal Palace", color: "#1B458F" },
  EVE: { code: "EVE", name: "Everton", color: "#003399" },
  FUL: { code: "FUL", name: "Fulham", color: "#F5F5F5" },
  HUL: { code: "HUL", name: "Hull City", color: "#F5A12D" },
  IPS: { code: "IPS", name: "Ipswich", color: "#3A64A3" },
  LEE: { code: "LEE", name: "Leeds United", color: "#FFCD00" },
  LIV: { code: "LIV", name: "Liverpool", color: "#C8102E" },
  MCI: { code: "MCI", name: "Man City", color: "#6CABDD" },
  MUN: { code: "MUN", name: "Man United", color: "#DA291C" },
  NEW: { code: "NEW", name: "Newcastle", color: "#BBBBBB" },
  NFO: { code: "NFO", name: "Nott’m Forest", color: "#DD0000" },
  SUN: { code: "SUN", name: "Sunderland", color: "#EB172B" },
  TOT: { code: "TOT", name: "Tottenham", color: "#E8EEF4" },
};

export function isClubCode(value: string): value is ClubCode {
  return (CLUB_CODES as readonly string[]).includes(value);
}
