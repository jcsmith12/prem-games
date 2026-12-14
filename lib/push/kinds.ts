/**
 * Personal push notifications (phone / desktop), one switch per kind on the
 * Settings screen. Separate from the Teams chat messages in lib/notify.
 */

export type PushKind = "reminders" | "chooser" | "results" | "goals" | "news";

export const PUSH_KINDS: readonly {
  kind: PushKind;
  label: string;
  detail: string;
  default: boolean;
}[] = [
  {
    kind: "reminders",
    label: "Pick reminders",
    detail: "2 hours before lock, only if you haven't picked or predicted yet.",
    default: true,
  },
  {
    kind: "chooser",
    label: "Your turn to choose",
    detail: "When it's your week to choose the Points are Bad game.",
    default: true,
  },
  {
    kind: "results",
    label: "Your results",
    detail: "How your Survivor club got on, and your Points are Bad points.",
    default: true,
  },
  {
    kind: "goals",
    label: "Goals in your games",
    detail: "Each goal in your Survivor club's game and the Points are Bad game.",
    default: false,
  },
  {
    kind: "news",
    label: "League news",
    detail: "Matchweek opens, the Points are Bad game, everyone's predictions, the tables.",
    default: false,
  },
];

export const isPushKind = (k: unknown): k is PushKind => PUSH_KINDS.some((p) => p.kind === k);

/** A player's switches, with the defaults filled in for any they haven't touched. */
export function withDefaults(
  rows: readonly { kind: string; enabled: boolean }[],
): Record<PushKind, boolean> {
  return Object.fromEntries(
    PUSH_KINDS.map((p) => [p.kind, rows.find((r) => r.kind === p.kind)?.enabled ?? p.default]),
  ) as Record<PushKind, boolean>;
}

/**
 * The browser push services we will POST to. Subscriptions are supplied by
 * the browser via the client, so anything else is refused (no SSRF).
 */
const PUSH_HOSTS = [
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export function isPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    u.protocol === "https:" &&
    !u.username &&
    !u.password &&
    u.port === "" &&
    PUSH_HOSTS.some((h) => h.test(u.hostname))
  );
}
