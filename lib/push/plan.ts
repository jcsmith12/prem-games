import type { NotifyKind } from "../notify/cards";
import { planNotifications, type Snapshot, type SnapshotFixture } from "../notify/plan";
import type { PushKind } from "./kinds";

/**
 * Which personal push notifications are due right now. Pure: the runner loads
 * a snapshot, this decides, and the push_sent table's (player, key) primary
 * key makes sure each one goes to a player once at most.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const LIVE_OR_DONE = new Set(["IN_PLAY", "PAUSED", "FINISHED"]);

export interface PushPlayer {
  id: string;
  name: string;
  prefs: Record<PushKind, boolean>;
}

export interface PushSurvivorPick {
  name: string;
  matchweek: number;
  club: string;
  outcome: "win" | "draw" | "loss" | "void" | null;
  fixture: SnapshotFixture;
}

export interface PushSnapshot {
  /** The same snapshot the Teams messages are planned from. */
  team: Snapshot;
  /** Players with at least one device turned on. */
  players: PushPlayer[];
  /** Survivor picks for the current and previous matchweek. */
  survivorPicks: PushSurvivorPick[];
}

export interface PushMessage {
  playerId: string;
  kind: PushKind;
  key: string;
  title: string;
  body: string;
  url: string;
  /** Seconds the push service should keep trying to deliver it. */
  ttl: number;
  urgent: boolean;
}

const VERB = { win: "won", draw: "drew", loss: "lost", void: "called off" } as const;

const score = (f: SnapshotFixture) => `${f.home} ${f.homeGoals}–${f.awayGoals} ${f.away}`;

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

/** 1-based place with ties sharing a place (two on 29 are both 2nd). */
function place(rows: readonly { name: string; value: number }[], name: string): number | null {
  const me = rows.find((r) => r.name === name);
  if (!me) return null;
  return rows.filter((r) => r.value < me.value).length + 1;
}

/** League news reuses the Teams planner; these Teams kinds become news pushes. */
const NEWS_FROM: Record<NotifyKind, boolean> = {
  open: true,
  chosen: true,
  reveal: true,
  results: true,
  // Covered personally by "reminders" and "chooser".
  lock: false,
  chooser: false,
};

export function planPush(s: PushSnapshot): PushMessage[] {
  const team = s.team;
  const t = team.now.getTime();
  const url = team.url;
  const within = (from: number, to: number) => t >= from && t < to;
  const byName = new Map(s.players.map((p) => [p.name, p]));
  const out: PushMessage[] = [];
  const add = (
    name: string,
    kind: PushKind,
    key: string,
    msg: { title: string; body: string; path: string; ttl: number; urgent?: boolean },
  ) => {
    const p = byName.get(name);
    if (!p?.prefs[kind]) return;
    if (out.some((m) => m.playerId === p.id && m.key === key)) return;
    out.push({
      playerId: p.id,
      kind,
      key,
      title: msg.title,
      body: msg.body,
      url: `${url}${msg.path}`,
      ttl: msg.ttl,
      urgent: msg.urgent ?? false,
    });
  };

  const c = team.current;
  const w = c?.pab && c.pab.status !== "void" ? c.pab : null;

  // ── Pick reminders: 2 hours before lock, only for people still to pick.
  if (c?.firstKickoff) {
    const fk = Date.parse(c.firstKickoff);
    if (within(fk - 2 * HOUR, fk))
      for (const name of c.survivorMissing)
        add(name, "reminders", `remind:survivor:mw${c.number}`, {
          title: "Survivor: make your pick",
          body: `Matchweek ${c.number}'s first games kick off in 2 hours and you haven't picked yet.`,
          path: "/survivor",
          ttl: 2 * 3600,
          urgent: true,
        });

    // ── Your turn to choose the PaB game (same window as the Teams nudge).
    if (w?.status === "awaiting_choice" && within(fk - 2 * DAY, fk))
      add(w.chooser, "chooser", `chooser:wk${w.number}`, {
        title: "Your turn to choose",
        body: `Choose the Points are Bad game for week ${w.number} so everyone can get their scores in.`,
        path: "/points",
        ttl: DAY / 1000,
      });
  }
  if (w?.fixture) {
    const ko = Date.parse(w.fixture.kickoff);
    if (w.status === "open" && within(ko - 2 * HOUR, ko))
      for (const e of w.entries.filter((e) => e.home == null))
        add(e.name, "reminders", `remind:pab:wk${w.number}`, {
          title: "Points are Bad locks in 2 hours",
          body: `You haven't predicted ${w.fixture.home} v ${w.fixture.away} yet.`,
          path: "/points",
          ttl: 2 * 3600,
          urgent: true,
        });
  }

  // ── Your results: as soon as each game is scored, for two days.
  for (const p of s.survivorPicks) {
    const f = p.fixture;
    if (!p.outcome || f.homeGoals == null || f.awayGoals == null) continue;
    const ko = Date.parse(f.kickoff);
    if (!within(ko, ko + 2 * DAY)) continue;
    const left = team.survivorTop.find((r) => r.name === p.name)?.left;
    const leftText = left == null ? "" : ` ${left} club${left === 1 ? "" : "s"} left.`;
    const body =
      p.outcome === "win"
        ? `${score(f)}. ${p.club} ticked off.${leftText}`
        : p.outcome === "void"
          ? `${f.home} v ${f.away} didn't count this week.${leftText}`
          : `${score(f)}. No tick this week.${leftText}`;
    add(p.name, "results", `result:survivor:mw${p.matchweek}`, {
      title: `Survivor: ${p.club} ${VERB[p.outcome]}`,
      body,
      path: "/survivor",
      ttl: DAY / 1000,
    });
  }
  const pabTable = team.pabTop.map((r) => ({ name: r.name, value: r.total }));
  for (const pw of [c?.pab, team.previous?.pab]) {
    if (!pw || pw.status !== "scored" || !pw.fixture || pw.fixture.homeGoals == null) continue;
    const f = pw.fixture;
    const ko = Date.parse(f.kickoff);
    if (!within(ko, ko + 2 * DAY)) continue;
    for (const e of pw.entries) {
      const pts =
        e.home == null ? 5 : Math.abs(e.home - f.homeGoals!) + Math.abs(e.away! - f.awayGoals!);
      const guess = e.home == null ? "No prediction" : `You went ${e.home}–${e.away}`;
      const rank = place(pabTable, e.name);
      const total = team.pabTop.find((r) => r.name === e.name)?.total;
      const standing = rank && total != null ? ` You're ${ordinal(rank)} on ${total}.` : "";
      add(e.name, "results", `result:pab:wk${pw.number}`, {
        title: `Points are Bad: ${pts} point${pts === 1 ? "" : "s"}`,
        body: `${score(f)}. ${guess}.${standing}`,
        path: "/points",
        ttl: DAY / 1000,
      });
    }
  }

  // ── Goals in your games: one push per new score, while it's on.
  const games = new Map<string, Map<number, { f: SnapshotFixture; why: string[] }>>();
  const watch = (name: string, f: SnapshotFixture, why: string) => {
    if (f.id == null) return;
    const mine = games.get(name) ?? new Map();
    const g = mine.get(f.id) ?? { f, why: [] };
    g.why.push(why);
    mine.set(f.id, g);
    games.set(name, mine);
  };
  if (c) {
    for (const p of s.survivorPicks.filter((p) => p.matchweek === c.number))
      watch(p.name, p.fixture, `your Survivor pick (${p.club})`);
    if (w?.fixture) for (const e of w.entries) watch(e.name, w.fixture, "the Points are Bad game");
  }
  for (const [name, mine] of games)
    for (const { f, why } of mine.values()) {
      if (!f.status || !LIVE_OR_DONE.has(f.status)) continue;
      if (f.homeGoals == null || f.awayGoals == null || f.homeGoals + f.awayGoals === 0) continue;
      const ko = Date.parse(f.kickoff);
      if (!within(ko, ko + 3 * HOUR)) continue;
      const body = why.join(" and ");
      add(name, "goals", `goal:f${f.id}:${f.homeGoals}-${f.awayGoals}`, {
        title: `Goal: ${score(f)}`,
        body: body.charAt(0).toUpperCase() + body.slice(1) + ".",
        path: "/fixtures",
        ttl: 1800,
        urgent: true,
      });
    }

  // ── League news: the Teams messages, as pushes.
  const news = planNotifications({ ...team, enabled: NEWS_FROM });
  for (const d of news)
    for (const p of s.players) {
      const facts = d.card.facts?.map((f) => `${f.title} ${f.value}`).join(", ");
      add(p.name, "news", `news:${d.key}`, {
        title: d.card.title,
        body: facts ? `${d.card.text} ${facts}` : d.card.text,
        path: d.card.button ? d.card.button.url.slice(url.length) || "/" : "/",
        ttl: DAY / 1000,
      });
    }

  return out;
}
