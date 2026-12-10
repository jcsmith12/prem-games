export const LEAGUE_ZONES = {
  PT: "America/Los_Angeles",
  UK: "Europe/London",
} as const;
export type LeagueZone = keyof typeof LEAGUE_ZONES;

/** "11:00am" style kickoff time in the given IANA zone. */
export function formatKickoff(kickoff: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  })
    .format(kickoff)
    .replace(" ", "")
    .toLowerCase();
}

/** "Saturday 12 Dec" style day label in the given zone. */
export function formatDay(kickoff: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone,
  }).formatToParts(kickoff);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}`;
}

/** Key for grouping kickoffs by calendar day in a zone (YYYY-MM-DD). */
export function dayKey(kickoff: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(kickoff);
}
