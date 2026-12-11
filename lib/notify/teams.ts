import type { TeamsPayload } from "./cards";

export interface SendResult {
  ok: boolean;
  attempts: number;
  error?: string;
}

/**
 * POST a card to the Teams Workflows webhook, retrying with backoff
 * (3 attempts). Never throws, and never includes the URL in errors: it is a
 * secret that lets anyone post into the chat.
 */
export async function sendToTeams(
  url: string,
  payload: TeamsPayload,
  opts: { fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; attempts?: number } = {},
): Promise<SendResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const max = opts.attempts ?? 3;
  let error = "";
  for (let attempt = 1; attempt <= max; attempt++) {
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
      });
      // Workflows answers 202 Accepted; any 2xx is fine.
      if (res.ok) return { ok: true, attempts: attempt };
      error = `HTTP ${res.status}`;
      if (res.status < 500 && res.status !== 429) return { ok: false, attempts: attempt, error };
    } catch (e) {
      error = e instanceof Error ? e.name : "network error";
    }
    if (attempt < max) await sleep(2 ** attempt * 1000);
  }
  return { ok: false, attempts: max, error };
}
