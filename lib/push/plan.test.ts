import { describe, expect, it } from "vitest";
import type { NotifyKind } from "../notify/cards";
import type { Snapshot } from "../notify/plan";
import { isPushEndpoint, withDefaults, type PushKind } from "./kinds";
import { ordinal, planPush, type PushPlayer, type PushSnapshot } from "./plan";

const URL = "https://prem-games.example";
const FK = "2026-12-12T15:00:00Z"; // MW15 first kickoff
const PAB_KO = "2026-12-13T19:00:00Z"; // Palace v Man United
const at = (iso: string, hours = 0) => new Date(Date.parse(iso) + hours * 3_600_000);
const teamOff = Object.fromEntries(
  ["open", "chooser", "chosen", "lock", "reveal", "results"].map((k) => [k, false]),
) as Record<NotifyKind, boolean>;
const allOn: Record<PushKind, boolean> = {
  reminders: true,
  chooser: true,
  results: true,
  goals: true,
  news: true,
};
const player = (name: string, prefs: Partial<Record<PushKind, boolean>> = {}): PushPlayer => ({
  id: `id-${name}`,
  name,
  prefs: { ...allOn, ...prefs },
});

const PAB_FIXTURE = {
  id: 501,
  status: "TIMED",
  home: "Crystal Palace",
  away: "Man United",
  kickoff: PAB_KO,
  homeGoals: null,
  awayGoals: null,
};
const ARS_FIXTURE = {
  id: 502,
  status: "TIMED",
  home: "Arsenal",
  away: "Everton",
  kickoff: FK,
  homeGoals: null,
  awayGoals: null,
};

function snap(now: Date, patch: Partial<PushSnapshot> = {}): PushSnapshot {
  const team: Snapshot = {
    now,
    url: URL,
    current: {
      number: 15,
      firstKickoff: FK,
      status: "open",
      survivorMissing: ["Kai"],
      pab: {
        number: 15,
        status: "open",
        chooser: "James",
        fixture: { ...PAB_FIXTURE },
        entries: [
          { name: "James", home: 1, away: 2 },
          { name: "Kai", home: null, away: null },
        ],
      },
    },
    previous: null,
    survivorTop: [
      { name: "James", left: 12 },
      { name: "Kai", left: 14 },
    ],
    pabTop: [
      { name: "James", total: 29 },
      { name: "Kai", total: 49 },
    ],
    pabBot: 26,
    enabled: teamOff,
  };
  return {
    team,
    players: [player("James"), player("Kai")],
    survivorPicks: [
      { name: "James", matchweek: 15, club: "Arsenal", outcome: null, fixture: { ...ARS_FIXTURE } },
    ],
    ...patch,
  };
}
const sent = (s: PushSnapshot) => planPush(s).map((m) => `${m.playerId.slice(3)} ${m.key}`);

describe("planPush", () => {
  it("reminds only the people still to pick, in the 2 hours before lock", () => {
    expect(sent(snap(at(FK, -1)))).toContain("Kai remind:survivor:mw15");
    expect(sent(snap(at(FK, -1)))).not.toContain("James remind:survivor:mw15");
    expect(sent(snap(at(FK, -3)))).not.toContain("Kai remind:survivor:mw15");
    expect(sent(snap(at(PAB_KO, -1)))).toContain("Kai remind:pab:wk15");
    expect(sent(snap(at(PAB_KO, -1)))).not.toContain("James remind:pab:wk15");
    expect(sent(snap(at(PAB_KO, 0.1)))).not.toContain("Kai remind:pab:wk15");
  });

  it("respects each person's switches", () => {
    const s = snap(at(FK, -1), { players: [player("James"), player("Kai", { reminders: false })] });
    expect(sent(s)).not.toContain("Kai remind:survivor:mw15");
  });

  it("skips people with no device turned on", () => {
    const s = snap(at(FK, -1), { players: [player("James")] });
    expect(planPush(s).some((m) => m.key === "remind:survivor:mw15")).toBe(false);
  });

  it("tells the chooser it's their turn in the last 48 hours", () => {
    const s = snap(at(FK, -30));
    s.team.current!.pab = { ...s.team.current!.pab!, status: "awaiting_choice", fixture: null };
    expect(sent(s)).toEqual(expect.arrayContaining(["James chooser:wk15"]));
    expect(sent(s)).not.toContain("Kai chooser:wk15");
    expect(sent({ ...s, team: { ...s.team, now: at(FK, -50) } })).not.toContain(
      "James chooser:wk15",
    );
  });

  it("sends your Survivor result once the game is scored", () => {
    const s = snap(at(FK, 2.5));
    s.survivorPicks[0] = {
      ...s.survivorPicks[0],
      outcome: "win",
      fixture: { ...ARS_FIXTURE, status: "FINISHED", homeGoals: 2, awayGoals: 0 },
    };
    const m = planPush(s).find((m) => m.key === "result:survivor:mw15")!;
    expect(m.title).toBe("Survivor: Arsenal won");
    expect(m.body).toBe("Arsenal 2–0 Everton. Arsenal ticked off. 12 clubs left.");
    expect(m.url).toBe(`${URL}/survivor`);

    s.survivorPicks[0].outcome = "draw";
    s.survivorPicks[0].fixture = { ...s.survivorPicks[0].fixture, homeGoals: 1, awayGoals: 1 };
    expect(planPush(s).find((m) => m.key === "result:survivor:mw15")!.body).toBe(
      "Arsenal 1–1 Everton. No tick this week. 12 clubs left.",
    );
    expect(sent({ ...s, team: { ...s.team, now: at(FK, 50) } })).not.toContain(
      "James result:survivor:mw15",
    );
  });

  it("sends each player their Points are Bad points with their place", () => {
    const s = snap(at(PAB_KO, 2.5));
    s.team.current!.pab = {
      ...s.team.current!.pab!,
      status: "scored",
      fixture: { ...PAB_FIXTURE, status: "FINISHED", homeGoals: 2, awayGoals: 1 },
    };
    const msgs = planPush(s).filter((m) => m.key === "result:pab:wk15");
    expect(msgs.map((m) => [m.playerId, m.title, m.body])).toEqual([
      [
        "id-James",
        "Points are Bad: 2 points",
        "Crystal Palace 2–1 Man United. You went 1–2. You're 1st on 29.",
      ],
      [
        "id-Kai",
        "Points are Bad: 5 points",
        "Crystal Palace 2–1 Man United. No prediction. You're 2nd on 49.",
      ],
    ]);
  });

  it("sends one goal alert per new score, merging reasons for the same game", () => {
    const s = snap(at(PAB_KO, 0.5));
    const live = { ...PAB_FIXTURE, status: "IN_PLAY", homeGoals: 1, awayGoals: 0 };
    s.team.current!.pab = { ...s.team.current!.pab!, status: "locked", fixture: live };
    s.survivorPicks = [
      { name: "James", matchweek: 15, club: "Crystal Palace", outcome: null, fixture: live },
    ];
    const goals = planPush(s).filter((m) => m.kind === "goals");
    expect(goals.map((m) => [m.playerId, m.key, m.title, m.body])).toEqual([
      [
        "id-James",
        "goal:f501:1-0",
        "Goal: Crystal Palace 1–0 Man United",
        "Your Survivor pick (Crystal Palace) and the Points are Bad game.",
      ],
      [
        "id-Kai",
        "goal:f501:1-0",
        "Goal: Crystal Palace 1–0 Man United",
        "The Points are Bad game.",
      ],
    ]);
    // 0–0 is not a goal, and games that haven't started don't alert.
    s.team.current!.pab!.fixture = { ...live, homeGoals: 0 };
    s.survivorPicks[0].fixture = s.team.current!.pab!.fixture;
    expect(planPush(s).filter((m) => m.kind === "goals")).toEqual([]);
  });

  it("only sends league news to people who switched it on", () => {
    const s = snap(at(FK, -95), { players: [player("James", { news: false }), player("Kai")] });
    const news = planPush(s).filter((m) => m.kind === "news");
    expect(news.map((m) => `${m.playerId} ${m.key}`)).toEqual(
      expect.arrayContaining(["id-Kai news:open:mw15"]),
    );
    expect(news.some((m) => m.playerId === "id-James")).toBe(false);
    expect(news.find((m) => m.key === "news:open:mw15")!.url).toBe(`${URL}/survivor`);
  });

  it("never turns the Teams lock or chooser messages into news", () => {
    const s = snap(at(FK, -1));
    expect(planPush(s).some((m) => m.key.startsWith("news:lock"))).toBe(false);
  });
});

describe("push helpers", () => {
  it("fills in defaults for switches the player hasn't touched", () => {
    expect(withDefaults([{ kind: "goals", enabled: true }])).toEqual({
      reminders: true,
      chooser: true,
      results: true,
      goals: true,
      news: false,
    });
  });

  it("only accepts real browser push services as endpoints", () => {
    expect(isPushEndpoint("https://web.push.apple.com/QGuQ")).toBe(true);
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isPushEndpoint("https://wns2-par02p.notify.windows.com/w/?token=x")).toBe(true);
    expect(isPushEndpoint("http://web.push.apple.com/x")).toBe(false);
    expect(isPushEndpoint("https://evil.example/web.push.apple.com")).toBe(false);
    expect(isPushEndpoint("https://web.push.apple.com.evil.example/x")).toBe(false);
    expect(isPushEndpoint("https://localhost:8080/x")).toBe(false);
    expect(isPushEndpoint("not a url")).toBe(false);
  });

  it("formats places", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
    ]);
  });
});
