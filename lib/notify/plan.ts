import { cards, type Card, type NotifyKind } from "./cards";

/**
 * Which Teams messages are due right now (BUILD_GUIDE §7). Pure: the runner
 * loads a snapshot, this decides, and the notifications_sent table's unique
 * key makes sure each message goes out once at most.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface SnapshotFixture {
  /** fixtures.id and API status; the push planner uses them for goal alerts. */
  id?: number;
  status?: string;
  home: string;
  away: string;
  kickoff: string;
  homeGoals: number | null;
  awayGoals: number | null;
}

export interface SnapshotPabWeek {
  number: number;
  status: "awaiting_choice" | "open" | "locked" | "scored" | "void";
  chooser: string;
  fixture: SnapshotFixture | null;
  /** Everyone in Points are Bad, with their prediction if they made one. */
  entries: { name: string; home: number | null; away: number | null }[];
}

export interface Snapshot {
  now: Date;
  url: string;
  /** The matchweek being played or next up (first not complete). */
  current: {
    number: number;
    firstKickoff: string | null;
    status: "upcoming" | "open" | "locked" | "complete";
    /** Survivor players who haven't picked for this matchweek. */
    survivorMissing: string[];
    pab: SnapshotPabWeek | null;
  } | null;
  /** The most recent completed matchweek, for the results messages. */
  previous: {
    number: number;
    lastKickoff: string;
    ticked: { name: string; club: string }[];
    pab: SnapshotPabWeek | null;
  } | null;
  survivorTop: { name: string; left: number }[];
  pabTop: { name: string; total: number }[];
  pabBot: number;
  enabled: Record<NotifyKind, boolean>;
}

export interface Due {
  kind: NotifyKind;
  key: string;
  card: Card;
}

/** Times are shown in Pacific time, like the app. */
export function ptTime(iso: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "short",
  }).format(d);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    minute: "2-digit",
  })
    .format(d)
    .replace(" ", "")
    .toLowerCase();
  return `${day} ${time}`;
}

const game = (f: SnapshotFixture) => `${f.home} v ${f.away}`;

export function planNotifications(s: Snapshot): Due[] {
  const out: Due[] = [];
  const t = s.now.getTime();
  /** In the window [from, to): sent late if the cron was down, but never stale. */
  const within = (from: number, to: number) => t >= from && t < to;
  const add = (kind: NotifyKind, key: string, card: Card) => {
    if (s.enabled[kind]) out.push({ kind, key, card });
  };

  const c = s.current;
  if (c?.firstKickoff) {
    const fk = Date.parse(c.firstKickoff);
    if (within(fk - 4 * DAY, Math.min(fk - 2 * HOUR, fk - 4 * DAY + DAY)))
      add("open", `open:mw${c.number}`, cards.open(c.number, ptTime(c.firstKickoff), s.url));
    if (within(fk - 2 * HOUR, fk) && c.survivorMissing.length)
      add("lock", `lock:survivor:mw${c.number}`, cards.lock("survivor", c.survivorMissing, s.url));

    const w = c.pab;
    if (w && w.status !== "void") {
      if (w.status === "awaiting_choice" && within(fk - 2 * DAY, fk))
        add("chooser", `chooser:wk${w.number}`, cards.chooser(w.number, w.chooser, s.url));
      if (w.fixture) {
        const ko = Date.parse(w.fixture.kickoff);
        if (w.status === "open" && t < ko)
          add(
            "chosen",
            `chosen:wk${w.number}:${w.fixture.home}-${w.fixture.away}`,
            cards.chosen(w.number, game(w.fixture), ptTime(w.fixture.kickoff), s.url),
          );
        const missing = w.entries.filter((e) => e.home == null).map((e) => e.name);
        if (within(ko - 2 * HOUR, ko) && missing.length)
          add("lock", `lock:pab:wk${w.number}`, cards.lock("pab", missing, s.url));
        if (within(ko, ko + 12 * HOUR) && (w.status === "locked" || w.status === "scored"))
          add(
            "reveal",
            `reveal:wk${w.number}`,
            cards.reveal(
              w.number,
              game(w.fixture),
              w.entries.map((e) => ({
                name: e.name,
                score: e.home == null ? null : `${e.home}–${e.away}`,
              })),
              s.url,
            ),
          );
      }
    }
  }

  // Results: once a matchweek is complete, for two days.
  const p = s.previous;
  if (p) {
    const end = Date.parse(p.lastKickoff) + 2 * HOUR;
    if (within(end, end + 2 * DAY))
      add(
        "results",
        `results:survivor:mw${p.number}`,
        cards.survivorResults(p.number, p.ticked, s.survivorTop.slice(0, 3), s.url),
      );
  }
  // A PaB week is scored as soon as its game finishes, which can be before the
  // whole matchweek is complete, so look at both weeks.
  for (const w of [c?.pab, p?.pab]) {
    if (!w || w.status !== "scored" || !w.fixture || w.fixture.homeGoals == null) continue;
    const end = Date.parse(w.fixture.kickoff) + 2 * HOUR;
    if (!within(end, end + 2 * DAY)) continue;
    const f = w.fixture;
    const result = `${f.home} ${f.homeGoals}–${f.awayGoals} ${f.away}`;
    const points = w.entries
      .map((e) => ({
        name: e.name,
        points:
          e.home == null ? 5 : Math.abs(e.home - f.homeGoals!) + Math.abs(e.away! - f.awayGoals!),
      }))
      .sort((a, b) => a.points - b.points || a.name.localeCompare(b.name));
    add(
      "results",
      `results:pab:wk${w.number}`,
      cards.pabResults(w.number, result, points, s.pabTop.slice(0, 3), s.pabBot, s.url),
    );
  }
  return out;
}
