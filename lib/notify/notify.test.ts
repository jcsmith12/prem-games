import { describe, expect, it, vi } from "vitest";
import { cards, toTeamsPayload, type NotifyKind } from "./cards";
import { planNotifications, ptTime, type Snapshot } from "./plan";
import { sendToTeams } from "./teams";

const URL = "https://prem-games.example";
const all: Record<NotifyKind, boolean> = {
  open: true,
  chooser: true,
  chosen: true,
  lock: true,
  reveal: true,
  results: true,
};
const FK = "2026-12-12T15:00:00Z"; // MW15 first kickoff, Sat 7:00am PT
const PAB_KO = "2026-12-13T19:00:00Z"; // Palace v Man United, Sun 11:00am PT
const at = (iso: string, hours = 0) => new Date(Date.parse(iso) + hours * 3_600_000);

function snap(now: Date, patch: Partial<Snapshot> = {}): Snapshot {
  return {
    now,
    url: URL,
    current: {
      number: 15,
      firstKickoff: FK,
      status: "open",
      survivorMissing: ["Dustin", "Kai"],
      pab: {
        number: 15,
        status: "open",
        chooser: "James",
        fixture: {
          home: "Crystal Palace",
          away: "Man United",
          kickoff: PAB_KO,
          homeGoals: null,
          awayGoals: null,
        },
        entries: [
          { name: "James", home: 1, away: 2 },
          { name: "Payton", home: 3, away: 4 },
          { name: "Kai", home: null, away: null },
        ],
      },
    },
    previous: null,
    survivorTop: [
      { name: "James", left: 12 },
      { name: "Andrew", left: 14 },
      { name: "Jace", left: 14 },
      { name: "Rio", left: 15 },
    ],
    pabTop: [
      { name: "Jace", total: 27 },
      { name: "James", total: 29 },
      { name: "Payton", total: 36 },
    ],
    pabBot: 26,
    enabled: all,
    ...patch,
  };
}
const keys = (s: Snapshot) => planNotifications(s).map((d) => d.key);

describe("planNotifications", () => {
  it("opens the matchweek in the day after it opens, and not again later", () => {
    expect(keys(snap(at(FK, -95)))).toContain("open:mw15");
    expect(keys(snap(at(FK, -97)))).not.toContain("open:mw15");
    expect(keys(snap(at(FK, -70)))).not.toContain("open:mw15");
  });

  it("reminds the chooser in the last 48 hours if no game is chosen", () => {
    const s = snap(at(FK, -30));
    s.current!.pab = { ...s.current!.pab!, status: "awaiting_choice", fixture: null };
    expect(keys(s)).toContain("chooser:wk15");
    expect(keys({ ...s, now: at(FK, -50) })).not.toContain("chooser:wk15");
  });

  it("announces the chosen game until kickoff, keyed by the game", () => {
    expect(keys(snap(at(FK, -30)))).toContain("chosen:wk15:Crystal Palace-Man United");
    expect(keys(snap(at(PAB_KO, 1)))).not.toContain("chosen:wk15:Crystal Palace-Man United");
  });

  it("warns 2 hours before each lock only about people still missing", () => {
    expect(keys(snap(at(FK, -1)))).toContain("lock:survivor:mw15");
    expect(keys(snap(at(FK, -3)))).not.toContain("lock:survivor:mw15");
    const done = snap(at(FK, -1));
    done.current!.survivorMissing = [];
    expect(keys(done)).not.toContain("lock:survivor:mw15");
    const pab = planNotifications(snap(at(PAB_KO, -1))).find((d) => d.key === "lock:pab:wk15")!;
    expect(pab.card.text).toBe("Still to predict: Kai.");
  });

  it("reveals predictions after kickoff", () => {
    const s = snap(at(PAB_KO, 0.5));
    s.current!.pab!.status = "locked";
    const d = planNotifications(s).find((x) => x.key === "reveal:wk15")!;
    expect(d.card.facts).toEqual([
      { title: "James", value: "1–2" },
      { title: "Payton", value: "3–4" },
      { title: "Kai", value: "No entry (5 pts)" },
    ]);
  });

  it("posts PaB results once scored, with each person's points", () => {
    const s = snap(at(PAB_KO, 3));
    s.current!.pab = {
      ...s.current!.pab!,
      status: "scored",
      fixture: { ...s.current!.pab!.fixture!, homeGoals: 1, awayGoals: 2 },
    };
    const d = planNotifications(s).find((x) => x.key === "results:pab:wk15")!;
    expect(d.card.title).toBe("Points are Bad: Crystal Palace 1–2 Man United");
    expect(d.card.text).toBe("Week 15: James 0, Payton 4, Kai 5.");
    expect(d.card.facts?.at(-1)).toEqual({ title: "The 1–1 bot", value: "26 pts" });
  });

  it("posts Survivor results for the last complete matchweek, for two days", () => {
    const previous = {
      number: 14,
      lastKickoff: "2026-12-08T20:00:00Z",
      ticked: [{ name: "Rio", club: "Leeds United" }],
      pab: null,
    };
    const d = planNotifications(snap(new Date("2026-12-08T23:00:00Z"), { previous })).find(
      (x) => x.key === "results:survivor:mw14",
    )!;
    expect(d.card.text).toBe("Ticked off: Rio (Leeds United).");
    expect(d.card.facts).toHaveLength(3);
    expect(keys(snap(new Date("2026-12-11T23:00:00Z"), { previous }))).not.toContain(
      "results:survivor:mw14",
    );
  });

  it("skips message types the admin turned off, and void weeks", () => {
    expect(keys(snap(at(FK, -1), { enabled: { ...all, lock: false } }))).not.toContain(
      "lock:survivor:mw15",
    );
    const s = snap(at(FK, -30));
    s.current!.pab!.status = "void";
    expect(keys(s).some((k) => k.includes("wk15"))).toBe(false);
  });
});

describe("cards", () => {
  it("wraps an Adaptive Card the way Teams Workflows expects", () => {
    expect(toTeamsPayload(cards.chosen(15, "Crystal Palace v Man United", ptTime(PAB_KO), URL)))
      .toMatchInlineSnapshot(`
      {
        "attachments": [
          {
            "content": {
              "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
              "actions": [
                {
                  "title": "Predict the score",
                  "type": "Action.OpenUrl",
                  "url": "https://prem-games.example/points",
                },
              ],
              "body": [
                {
                  "size": "Medium",
                  "text": "Week 15 game: Crystal Palace v Man United",
                  "type": "TextBlock",
                  "weight": "Bolder",
                  "wrap": true,
                },
                {
                  "text": "Kickoff Sun 11:00am PT. Get your scores in.",
                  "type": "TextBlock",
                  "wrap": true,
                },
              ],
              "type": "AdaptiveCard",
              "version": "1.4",
            },
            "contentType": "application/vnd.microsoft.card.adaptive",
            "contentUrl": null,
          },
        ],
        "type": "message",
      }
    `);
  });

  it("names people in a readable list", () => {
    expect(cards.lock("survivor", ["Dustin", "Kai", "Rio"], URL).text).toBe(
      "Still to pick: Dustin, Kai and Rio.",
    );
  });
});

describe("sendToTeams", () => {
  const payload = toTeamsPayload(cards.test(URL));
  const res = (status: number) => new Response(null, { status });

  it("retries server errors with backoff, then succeeds", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(res(502)).mockResolvedValueOnce(res(202));
    const sleep = vi.fn().mockResolvedValue(undefined);
    expect(await sendToTeams("https://hook", payload, { fetchImpl, sleep })).toEqual({
      ok: true,
      attempts: 2,
    });
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("gives up after 3 attempts and does not leak the URL", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("fetch failed https://secret-hook"));
    const r = await sendToTeams("https://secret-hook", payload, {
      fetchImpl,
      sleep: async () => {},
    });
    expect(r).toEqual({ ok: false, attempts: 3, error: "TypeError" });
  });

  it("does not retry a bad request", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(res(400));
    const r = await sendToTeams("https://hook", payload, { fetchImpl, sleep: async () => {} });
    expect(r).toEqual({ ok: false, attempts: 1, error: "HTTP 400" });
  });
});
