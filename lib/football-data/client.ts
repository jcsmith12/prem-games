import type { ApiMatchesResponse, ApiTeamsResponse } from "./types";

const BASE = "https://api.football-data.org/v4";

/** Free tier allows ~10 requests a minute; stay under it. */
const MIN_GAP_MS = 6_500;

export interface FootballDataOptions {
  token: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  maxAttempts?: number;
}

export class FootballDataError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export function createFootballDataClient(opts: FootballDataOptions) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const maxAttempts = opts.maxAttempts ?? 3;
  let lastCall = -Infinity;

  async function get<T>(path: string): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const wait = lastCall + MIN_GAP_MS - now();
      if (wait > 0) await sleep(wait);
      lastCall = now();

      const res = await fetchImpl(`${BASE}${path}`, {
        headers: { "X-Auth-Token": opts.token },
        cache: "no-store",
      });
      if (res.ok) return (await res.json()) as T;

      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= maxAttempts) {
        // Never include the token in errors or logs.
        throw new FootballDataError(`football-data.org ${path} → HTTP ${res.status}`, res.status);
      }
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 5_000,
      );
    }
  }

  return {
    seasonMatches: (season: number) =>
      get<ApiMatchesResponse>(`/competitions/PL/matches?season=${season}`),
    matchdayMatches: (season: number, matchday: number) =>
      get<ApiMatchesResponse>(`/competitions/PL/matches?season=${season}&matchday=${matchday}`),
    teams: (season: number) => get<ApiTeamsResponse>(`/competitions/PL/teams?season=${season}`),
  };
}

export type FootballDataClient = ReturnType<typeof createFootballDataClient>;
