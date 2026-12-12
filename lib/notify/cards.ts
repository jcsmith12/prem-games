/**
 * Adaptive Cards for the Teams "Football" chat, posted through a Workflows
 * webhook (BUILD_GUIDE §7). Kept deliberately simple: a title, a line or two
 * of text, an optional fact list and one button into the app.
 */

export type NotifyKind = "open" | "chooser" | "chosen" | "lock" | "reveal" | "results";

export const NOTIFY_KINDS: readonly { kind: NotifyKind; label: string }[] = [
  { kind: "open", label: "Matchweek opens" },
  { kind: "chooser", label: "Chooser reminder" },
  { kind: "chosen", label: "Points are Bad game chosen" },
  { kind: "lock", label: "2 hours to lock" },
  { kind: "reveal", label: "Predictions revealed" },
  { kind: "results", label: "Results scored" },
];

export interface Card {
  title: string;
  text: string;
  facts?: { title: string; value: string }[];
  button?: { title: string; url: string };
}

export interface TeamsPayload {
  type: "message";
  attachments: {
    contentType: "application/vnd.microsoft.card.adaptive";
    contentUrl: null;
    content: Record<string, unknown>;
  }[];
}

export function toTeamsPayload(card: Card): TeamsPayload {
  const body: Record<string, unknown>[] = [
    { type: "TextBlock", text: card.title, weight: "Bolder", size: "Medium", wrap: true },
    { type: "TextBlock", text: card.text, wrap: true },
  ];
  if (card.facts?.length) body.push({ type: "FactSet", facts: card.facts });
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body,
          ...(card.button
            ? {
                actions: [
                  { type: "Action.OpenUrl", title: card.button.title, url: card.button.url },
                ],
              }
            : {}),
        },
      },
    ],
  };
}

const list = (names: readonly string[]) =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export const cards = {
  open: (mw: number, firstKickoff: string, url: string): Card => ({
    title: `Matchweek ${mw} is open`,
    text: `First kickoff ${firstKickoff} PT. Each Survivor pick locks when that club's game kicks off.`,
    button: { title: "Make your picks", url: `${url}/survivor` },
  }),

  chooser: (week: number, chooser: string, url: string): Card => ({
    title: `Points are Bad: it's ${chooser}'s pick`,
    text: `${chooser}, choose the week ${week} game so everyone can get their scores in.`,
    button: { title: "Choose the game", url: `${url}/points` },
  }),

  chosen: (week: number, game: string, kickoff: string, url: string): Card => ({
    title: `Week ${week} game: ${game}`,
    text: `Kickoff ${kickoff} PT. Get your scores in.`,
    button: { title: "Predict the score", url: `${url}/points` },
  }),

  lock: (game: "survivor" | "pab", missing: readonly string[], url: string): Card => ({
    title:
      game === "survivor"
        ? "Survivor: first games kick off in 2 hours"
        : "Points are Bad locks in 2 hours",
    text: `Still to ${game === "survivor" ? "pick" : "predict"}: ${list(missing)}.`,
    button: {
      title: game === "survivor" ? "Make your pick" : "Predict the score",
      url: `${url}/${game === "survivor" ? "survivor" : "points"}`,
    },
  }),

  reveal: (
    week: number,
    game: string,
    predictions: readonly { name: string; score: string | null }[],
    url: string,
  ): Card => ({
    title: `Week ${week} predictions: ${game}`,
    text: "Kicked off. Here's what everyone went for.",
    facts: predictions.map((p) => ({ title: p.name, value: p.score ?? "No entry (5 pts)" })),
    button: { title: "Open Points are Bad", url: `${url}/points` },
  }),

  survivorResults: (
    mw: number,
    ticked: readonly { name: string; club: string }[],
    top: readonly { name: string; left: number }[],
    url: string,
  ): Card => ({
    title: `Survivor: matchweek ${mw} results`,
    text: ticked.length
      ? `Ticked off: ${ticked.map((t) => `${t.name} (${t.club})`).join(", ")}.`
      : "Nobody ticked a club off this week.",
    facts: top.map((t, i) => ({ title: `${i + 1}. ${t.name}`, value: `${t.left} left` })),
    button: { title: "See the table", url: `${url}/survivor` },
  }),

  pabResults: (
    week: number,
    result: string,
    points: readonly { name: string; points: number }[],
    top: readonly { name: string; total: number }[],
    bot: number,
    url: string,
  ): Card => ({
    title: `Points are Bad: ${result}`,
    text: `Week ${week}: ${points.map((p) => `${p.name} ${p.points}`).join(", ")}.`,
    facts: [
      ...top.map((t, i) => ({ title: `${i + 1}. ${t.name}`, value: `${t.total} pts` })),
      { title: "The 1–1 bot", value: `${bot} pts` },
    ],
    button: { title: "See the table", url: `${url}/points` },
  }),

  test: (url: string): Card => ({
    title: "Prem Games is connected",
    text: "This is a test from the admin page. Game updates will appear here.",
    button: { title: "Open Prem Games", url },
  }),
};
