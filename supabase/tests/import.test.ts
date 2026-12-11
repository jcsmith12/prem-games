/**
 * Runs the generated 2026-27 import against a test database whose fixtures
 * include every Points are Bad game with the sheet's scores, so the PaB
 * reconciliation must come out exact. Survivor results here are synthetic,
 * so only the mechanics are checked for Survivor.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import seedJson from "../../data/seed-2026-27.json";
import { CLUB_CODES } from "../../lib/clubs";
import { buildImportSql, type Seed } from "../../lib/import/season-sql";
import { createTestDatabase } from "./db";

const URL = process.env.DATABASE_URL;
const seed = seedJson as unknown as Seed;

describe.skipIf(!URL)("2026-27 season import", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let report: { check_name: string; detail: string; result: string }[] = [];

  beforeAll(async () => {
    ({ db, drop } = await createTestDatabase(URL!));
    const players = ["Andrew", "Dustin", "Jace", "James", "Kai", "Payton", "Rio"];
    for (const p of players) {
      await db.query("insert into players (display_name, email) values ($1, $2)", [
        p,
        `${p.toLowerCase()}@example.com`,
      ]);
      await db.query(
        "insert into survivor_entries (season_id, player_id) select s.id, p.id from seasons s, players p where s.is_current and p.display_name = $1",
        [p],
      );
    }
    for (const [i, p] of ["Andrew", "Kai", "James", "Payton", "Rio", "Jace"].entries()) {
      await db.query(
        "insert into pab_entries (season_id, player_id, rotation_order) select s.id, p.id, $2 from seasons s, players p where s.is_current and p.display_name = $1",
        [p, i + 1],
      );
    }

    // Matchweeks 1–15; each pairs all 20 clubs, including that week's PaB game.
    for (let mw = 1; mw <= 15; mw++) {
      const future = mw === 15;
      const { rows } = await db.query(
        `insert into matchweeks (season_id, number, first_kickoff, status)
         select id, $1, now() + ($2 || ' days')::interval, $3 from seasons where is_current returning id`,
        [mw, future ? 1 : mw - 20, future ? "open" : "complete"],
      );
      const week = seed.points_are_bad.weeks.find((w) => w.week === mw && w.home);
      const pairs: [string, string][] = [];
      const rest = CLUB_CODES.filter(
        (c) => !week || (c !== week.home && c !== week.away),
      ) as string[];
      // Weeks 1–3 were really played the other way round from how the sheet
      // writes them (as on the live site); the sheet's order comes up later.
      const flipped = week !== undefined && mw <= 3;
      if (week) pairs.push(flipped ? [week.away!, week.home!] : [week.home!, week.away!]);
      const rot = mw % rest.length;
      const order = [...rest.slice(rot), ...rest.slice(0, rot)];
      const pabPairs = new Set(seed.points_are_bad.weeks.map((w) => `${w.home}-${w.away}`));
      for (let i = 0; i < order.length; i += 2) {
        // Keep each PaB home/away pairing unique to its own week, as in a real season.
        const [h, a] = [order[i], order[i + 1]];
        pairs.push(pabPairs.has(`${h}-${a}`) ? [a, h] : [h, a]);
      }
      for (const [i, [h, a]] of pairs.entries()) {
        const isPab = week && i === 0;
        const hg = future
          ? null
          : isPab
            ? flipped
              ? week.final_away
              : week.final_home
            : (mw + i) % 3;
        const ag = future
          ? null
          : isPab
            ? flipped
              ? week.final_home
              : week.final_away
            : (mw * 2 + i) % 2;
        await db.query(
          `insert into fixtures (matchweek_id, home_club_id, away_club_id, kickoff, status, home_goals, away_goals)
           values ($1, (select id from clubs where code = $2), (select id from clubs where code = $3),
                   now() + ($4 || ' days')::interval, $5, $6, $7)`,
          [rows[0].id, h, a, future ? 1 : mw - 20, future ? "TIMED" : "FINISHED", hg, ag],
        );
      }
    }

    // The sheet-order pairings of weeks 1–3, still to be played in matchweek 16.
    await db.query(
      `insert into matchweeks (season_id, number, first_kickoff, status)
       select id, 16, now() + interval '30 days', 'upcoming' from seasons where is_current`,
    );
    for (const w of seed.points_are_bad.weeks.filter((w) => w.week <= 3)) {
      await db.query(
        `insert into fixtures (matchweek_id, home_club_id, away_club_id, kickoff, status)
         values ((select id from matchweeks where number = 16), (select id from clubs where code = $1),
                 (select id from clubs where code = $2), now() + interval '30 days', 'TIMED')`,
        [w.home, w.away],
      );
    }

    const res = await db.query(buildImportSql(seed));
    const results = Array.isArray(res) ? res : [res];
    report = results.find(
      (r) =>
        r.command === "SELECT" && r.fields.some((f: { name: string }) => f.name === "check_name"),
    )!.rows;
  }, 60_000);

  afterAll(async () => {
    await drop?.();
  });

  it("matches every pick and every PaB week to a fixture", () => {
    expect(report.filter((r) => r.result === "MISSING")).toEqual([]);
  });

  it("reproduces the sheet's PaB totals, the 1–1 bot and void weeks", () => {
    const pab = report.filter((r) => r.check_name.startsWith("points are bad"));
    expect(pab.length).toBe(7 + 12); // 6 players + bot, and 12 played weeks' results
    expect(pab.filter((r) => r.result !== "ok")).toEqual([]);
    expect(report.find((r) => r.check_name === "void weeks")?.detail).toBe("week 10, week 12");
  });

  it("scores a week the sheet writes the other way round, flipping predictions", async () => {
    const { rows } = await db.query(
      `select w.status, h.code as home, pr.home_goals, pr.away_goals
       from pab_weeks w join fixtures f on f.id = w.fixture_id join clubs h on h.id = f.home_club_id
       join pab_predictions pr on pr.week_id = w.id join pab_entries e on e.id = pr.entry_id
       join players p on p.id = e.player_id
       where w.week_number = 1 and p.display_name = 'James'`,
    );
    // Sheet: Spurs v Brentford, James 2–1. Real fixture: Brentford at home.
    expect(rows[0]).toEqual({ status: "scored", home: "BRE", home_goals: 1, away_goals: 2 });
    expect(report.find((r) => r.detail.startsWith("week 1 "))?.detail).toContain("played at BRE");
  });

  it("reports Survivor reconciliation per player", () => {
    expect(report.filter((r) => r.check_name === "survivor clubs left")).toHaveLength(7);
  });

  it("week 15 is open with James as chooser and two predictions", async () => {
    const { rows } = await db.query(
      `select w.status, p.display_name, (select count(*) from pab_predictions where week_id = w.id) as n
       from pab_weeks w join pab_entries e on e.id = w.chooser_entry_id join players p on p.id = e.player_id
       where w.week_number = 15`,
    );
    expect(rows[0]).toEqual({ status: "open", display_name: "James", n: 2 });
  });

  it("--fix-pab re-points played weeks and leaves Survivor and the current week alone", async () => {
    // Put week 1 back how the first import left it on the live site.
    await db.query(
      `update pab_weeks set status = 'open', fixture_id = (
         select f.id from fixtures f join matchweeks m on m.id = f.matchweek_id where m.number = 16 limit 1)
       where week_number = 1`,
    );
    const count = async (sql: string) => Number((await db.query(sql)).rows[0].n);
    const picks = await count("select count(*) as n from survivor_picks");
    const wk15 = await count(
      "select count(*) as n from pab_predictions pr join pab_weeks w on w.id = pr.week_id where w.week_number = 15",
    );
    const res = await db.query(buildImportSql(seed, { pabOnly: true }));
    const rows = (Array.isArray(res) ? res : [res]).find((r) =>
      r.fields?.some((f: { name: string }) => f.name === "check_name"),
    )!.rows as typeof report;
    expect(
      rows.filter((r) => r.check_name.startsWith("points are bad") && r.result !== "ok"),
    ).toEqual([]);
    expect(await count("select count(*) as n from survivor_picks")).toBe(picks);
    expect(
      await count(
        "select count(*) as n from pab_predictions pr join pab_weeks w on w.id = pr.week_id where w.week_number = 15",
      ),
    ).toBe(wk15);
  });

  it("refuses to run twice without --force", async () => {
    await expect(db.query(buildImportSql(seed))).rejects.toThrow(/already exist/);
    await db.query("rollback").catch(() => undefined);
  });
});
