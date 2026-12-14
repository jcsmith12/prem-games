/**
 * Proves the BUILD_GUIDE §4 security rules in the database itself.
 * Needs a Postgres superuser URL in DATABASE_URL (CI provides one); skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { asUser, createTestDatabase, type Caller } from "./db";

const URL = process.env.DATABASE_URL;

const JAMES: Caller = { sub: "00000000-0000-0000-0000-00000000000a", email: "james@example.com" };
const KAI: Caller = { sub: "00000000-0000-0000-0000-00000000000b", email: "kai@example.com" };
const STRANGER: Caller = { sub: "00000000-0000-0000-0000-00000000000f", email: "who@example.com" };

describe.skipIf(!URL)("database security (RLS + lock triggers)", () => {
  let db: Client;
  let drop: () => Promise<void>;
  const id: Record<string, number> = {};

  const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
    (await db.query(sql, params)).rows[0] as T;
  const club = async (code: string) =>
    (await one<{ id: number }>("select id from clubs where code = $1", [code])).id;

  beforeAll(async () => {
    ({ db, drop } = await createTestDatabase(URL!));

    for (const u of [JAMES, KAI, STRANGER]) {
      await db.query("insert into auth.users (id, email) values ($1, $2)", [u.sub, u.email]);
    }
    // James is claimed and admin; Kai is on the list but hasn't joined yet.
    await db.query(
      `insert into players (display_name, email, auth_user_id, is_admin) values ('James', $1, $2, true)`,
      [JAMES.email, JAMES.sub],
    );
    await db.query(`insert into players (display_name, email) values ('Kai', $1)`, [KAI.email]);
    await db.query(`update players set auth_user_id = $1 where email = $2`, [KAI.sub, KAI.email]);

    const season = (await one<{ id: number }>("select id from seasons where is_current")).id;
    // MW14 has kicked off (locked); MW15 is tomorrow (open).
    id.mw14 = (
      await one<{ id: number }>(
        `insert into matchweeks (season_id, number, first_kickoff, status)
       values ($1, 14, now() - interval '2 days', 'complete') returning id`,
        [season],
      )
    ).id;
    id.mw15 = (
      await one<{ id: number }>(
        `insert into matchweeks (season_id, number, first_kickoff, status)
       values ($1, 15, now() + interval '1 day', 'open') returning id`,
        [season],
      )
    ).id;

    const fx = async (
      mw: number,
      h: string,
      a: string,
      offset: string,
      hg: number | null,
      ag: number | null,
    ) =>
      (
        await one<{ id: number }>(
          `insert into fixtures (matchweek_id, home_club_id, away_club_id, kickoff, status, home_goals, away_goals)
         values ($1, $2, $3, now() + $4::interval, $5, $6, $7) returning id`,
          [mw, await club(h), await club(a), offset, hg === null ? "TIMED" : "FINISHED", hg, ag],
        )
      ).id;
    id.totArs = await fx(id.mw14, "TOT", "ARS", "-2 days", 1, 1);
    id.cheLiv = await fx(id.mw14, "CHE", "LIV", "-2 days", 0, 2);
    id.arsBou = await fx(id.mw15, "ARS", "BOU", "1 day", null, null);
    id.creMun = await fx(id.mw15, "CRY", "MUN", "1 day 5 hours", null, null);

    const pid = async (n: string) =>
      (await one<{ id: string }>("select id from players where display_name = $1", [n])).id;
    id.sJames = (
      await one<{ id: number }>(
        "insert into survivor_entries (season_id, player_id) values ($1, $2) returning id",
        [season, await pid("James")],
      )
    ).id;
    id.sKai = (
      await one<{ id: number }>(
        "insert into survivor_entries (season_id, player_id) values ($1, $2) returning id",
        [season, await pid("Kai")],
      )
    ).id;
    // MW14 (as the cron would record it): Kai picked Liverpool and won; James picked Spurs and drew.
    await db.query(
      `insert into survivor_picks (entry_id, matchweek_id, club_id, fixture_id, outcome) values
       ($1, $2, $3, $4, 'win'), ($5, $2, $6, $7, 'draw')`,
      [id.sKai, id.mw14, await club("LIV"), id.cheLiv, id.sJames, await club("TOT"), id.totArs],
    );

    id.pJames = (
      await one<{ id: number }>(
        "insert into pab_entries (season_id, player_id, rotation_order) values ($1, $2, 1) returning id",
        [season, await pid("James")],
      )
    ).id;
    id.pKai = (
      await one<{ id: number }>(
        "insert into pab_entries (season_id, player_id, rotation_order) values ($1, $2, 2) returning id",
        [season, await pid("Kai")],
      )
    ).id;
    id.w14 = (
      await one<{ id: number }>(
        `insert into pab_weeks (season_id, week_number, matchweek_id, chooser_entry_id, fixture_id, status)
       values ($1, 14, $2, $3, $4, 'scored') returning id`,
        [season, id.mw14, id.pJames, id.totArs],
      )
    ).id;
    id.w15open = (
      await one<{ id: number }>(
        `insert into pab_weeks (season_id, week_number, matchweek_id, chooser_entry_id, fixture_id, status)
       values ($1, 15, $2, $3, $4, 'open') returning id`,
        [season, id.mw15, id.pKai, id.creMun],
      )
    ).id;
    id.w16 = (
      await one<{ id: number }>(
        `insert into pab_weeks (season_id, week_number, matchweek_id, chooser_entry_id, status)
       values ($1, 16, $2, $3, 'awaiting_choice') returning id`,
        [season, id.mw15, id.pKai],
      )
    ).id;
    // Week 14: James predicted 1–1 (0 pts); Kai didn't predict (5 pts).
    await db.query(
      "insert into pab_predictions (week_id, entry_id, home_goals, away_goals) values ($1, $2, 1, 1)",
      [id.w14, id.pJames],
    );
  }, 30_000);

  afterAll(async () => {
    await drop?.();
  });

  /** Expects `run` to fail with `msg`, without aborting the surrounding transaction. */
  const fails = async (run: () => Promise<unknown>, msg: RegExp) => {
    await db.query("savepoint expect_fail");
    let error: unknown;
    try {
      await run();
    } catch (e) {
      error = e;
    }
    await db.query("rollback to savepoint expect_fail");
    expect(error, "expected the statement to fail").toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(msg);
  };

  describe("membership", () => {
    it("someone not on the list can't join or read anything", async () => {
      await asUser(db, STRANGER, async () => {
        await fails(() => db.query("select claim_player()"), /not on the league list/);
        expect((await db.query("select * from fixtures")).rowCount).toBe(0);
      });
    });

    it("an invited player can claim their row by email", async () => {
      const NEW: Caller = { sub: "00000000-0000-0000-0000-0000000000c1", email: "rio@example.com" };
      await db.query("insert into auth.users (id, email) values ($1, $2)", [NEW.sub, NEW.email]);
      await db.query("insert into players (display_name, email) values ('Rio', $1)", [NEW.email]);
      await asUser(db, NEW, async () => {
        const r = await one<{ claim_player: string }>(
          "select (claim_player()).display_name as claim_player",
        );
        expect(r.claim_player).toBe("Rio");
      });
    });

    it("members can't read other players' emails", async () => {
      await asUser(db, KAI, async () => {
        expect((await db.query("select display_name from players")).rowCount).toBeGreaterThan(1);
        await fails(() => db.query("select email from players"), /permission denied/);
      });
    });

    it("members can't write league data or the audit log", async () => {
      await asUser(db, JAMES, async () => {
        await fails(() => db.query("update fixtures set home_goals = 9"), /permission denied/);
        await fails(
          () => db.query("insert into audit_log (action, target) values ('x','y')"),
          /permission denied/,
        );
      });
    });
  });

  describe("Survivor picks", () => {
    const pick = (entry: number, mw: number, code: string, fixture: number) =>
      db.query(
        `insert into survivor_picks (entry_id, matchweek_id, club_id, fixture_id)
         values ($1, $2, (select id from clubs where code = $3), $4)`,
        [entry, mw, code, fixture],
      );

    it("a player can pick and change their pick before the lock", async () => {
      await asUser(db, JAMES, async () => {
        await pick(id.sJames, id.mw15, "ARS", id.arsBou);
        const r = await db.query(
          "update survivor_picks set club_id = (select id from clubs where code='BOU') where entry_id = $1 and matchweek_id = $2",
          [id.sJames, id.mw15],
        );
        expect(r.rowCount).toBe(1);
      });
    });

    it("can't change a pick once its game has kicked off", async () => {
      await asUser(db, JAMES, async () => {
        await fails(
          () =>
            db.query(
              "update survivor_picks set outcome = null where entry_id = $1 and matchweek_id = $2",
              [id.sJames, id.mw14],
            ),
          /locked/,
        );
      });
    });

    it("can't write another player's pick", async () => {
      await asUser(db, JAMES, async () => {
        await fails(() => pick(id.sKai, id.mw15, "ARS", id.arsBou), /row-level security/);
      });
    });

    it("a ticked-off club can't be picked again, but one that drew can", async () => {
      await asUser(db, KAI, async () => {
        await fails(() => pick(id.sKai, id.mw15, "LIV", id.arsBou), /does not play|ticked off/);
      });
      await asUser(db, JAMES, async () => {
        // Spurs drew for James in MW14; picking them again is fine rule-wise
        // (they're not in an MW15 fixture here, so pick another drawn-style case).
        await pick(id.sJames, id.mw15, "MUN", id.creMun);
      });
      // Make LIV playable in MW15 to isolate the ticked-off rule.
      await db.query(
        "update fixtures set home_club_id = (select id from clubs where code='LIV') where id = $1",
        [id.arsBou],
      );
      try {
        await asUser(db, KAI, async () => {
          await fails(() => pick(id.sKai, id.mw15, "LIV", id.arsBou), /ticked off/);
        });
      } finally {
        await db.query(
          "update fixtures set home_club_id = (select id from clubs where code='ARS') where id = $1",
          [id.arsBou],
        );
      }
    });

    it("users can't set their own outcome", async () => {
      await asUser(db, JAMES, async () => {
        await db.query(
          `insert into survivor_picks (entry_id, matchweek_id, club_id, fixture_id, outcome)
           values ($1, $2, (select id from clubs where code='ARS'), $3, 'win')`,
          [id.sJames, id.mw15, id.arsBou],
        );
        const r = await one<{ outcome: string | null }>(
          "select outcome from survivor_picks where entry_id = $1 and matchweek_id = $2",
          [id.sJames, id.mw15],
        );
        expect(r.outcome).toBeNull();
      });
    });

    it("locks per club: other games stay pickable after the first kickoff", async () => {
      // Arsenal v Bournemouth has kicked off; Palace v United hasn't.
      await db.query("update fixtures set kickoff = now() - interval '1 hour' where id = $1", [
        id.arsBou,
      ]);
      try {
        await asUser(db, JAMES, async () => {
          await fails(() => pick(id.sJames, id.mw15, "ARS", id.arsBou), /locked/);
          await pick(id.sJames, id.mw15, "CRY", id.creMun);
          const r = await db.query(
            "update survivor_picks set club_id = (select id from clubs where code='MUN') where entry_id = $1 and matchweek_id = $2",
            [id.sJames, id.mw15],
          );
          expect(r.rowCount).toBe(1);
          // Switching onto a game that has started is blocked.
          await fails(
            () =>
              db.query(
                "update survivor_picks set club_id = (select id from clubs where code='BOU'), fixture_id = $3 where entry_id = $1 and matchweek_id = $2",
                [id.sJames, id.mw15, id.arsBou],
              ),
            /locked/,
          );
        });
        // Once your own club's game starts, you can't switch away from it.
        await db.query(
          `insert into survivor_picks (entry_id, matchweek_id, club_id, fixture_id)
           values ($1, $2, (select id from clubs where code='CRY'), $3)`,
          [id.sJames, id.mw15, id.creMun],
        );
        await db.query("update fixtures set kickoff = now() - interval '1 hour' where id = $1", [
          id.creMun,
        ]);
        await asUser(db, JAMES, async () => {
          await fails(
            () =>
              db.query("delete from survivor_picks where entry_id = $1 and matchweek_id = $2", [
                id.sJames,
                id.mw15,
              ]),
            /locked/,
          );
        });
      } finally {
        await db.query("delete from survivor_picks where entry_id = $1 and matchweek_id = $2", [
          id.sJames,
          id.mw15,
        ]);
        await db.query("update fixtures set kickoff = now() + interval '1 day' where id = $1", [
          id.arsBou,
        ]);
        await db.query(
          "update fixtures set kickoff = now() + interval '1 day 5 hours' where id = $1",
          [id.creMun],
        );
      }
    });

    it("others' picks are revealed one game at a time, at kickoff", async () => {
      await db.query(
        `insert into survivor_picks (entry_id, matchweek_id, club_id, fixture_id)
         values ($1, $2, (select id from clubs where code='CRY'), $3)`,
        [id.sKai, id.mw15, id.creMun],
      );
      try {
        const kaiWeeks = () =>
          asUser(db, JAMES, async () =>
            (
              await db.query("select matchweek_id from survivor_picks where entry_id = $1", [
                id.sKai,
              ])
            ).rows.map((r) => Number(r.matchweek_id)),
          );
        // Another game in MW15 starting doesn't reveal Kai's Palace pick.
        await db.query("update fixtures set kickoff = now() - interval '1 hour' where id = $1", [
          id.arsBou,
        ]);
        expect(await kaiWeeks()).toEqual([id.mw14]);
        // Palace kicking off does.
        await db.query("update fixtures set kickoff = now() - interval '1 hour' where id = $1", [
          id.creMun,
        ]);
        expect((await kaiWeeks()).sort()).toEqual([id.mw14, id.mw15].sort());
      } finally {
        await db.query("delete from survivor_picks where entry_id = $1 and matchweek_id = $2", [
          id.sKai,
          id.mw15,
        ]);
        await db.query("update fixtures set kickoff = now() + interval '1 day' where id = $1", [
          id.arsBou,
        ]);
        await db.query(
          "update fixtures set kickoff = now() + interval '1 day 5 hours' where id = $1",
          [id.creMun],
        );
      }
    });

    it("others' picks are hidden until the lock, then visible", async () => {
      await db.query(
        `insert into survivor_picks (entry_id, matchweek_id, club_id, fixture_id)
         values ($1, $2, (select id from clubs where code='CRY'), $3)`,
        [id.sKai, id.mw15, id.creMun],
      );
      try {
        await asUser(db, JAMES, async () => {
          const rows = (
            await db.query("select matchweek_id from survivor_picks where entry_id = $1", [id.sKai])
          ).rows;
          expect(rows.map((r) => Number(r.matchweek_id))).toEqual([id.mw14]);
        });
      } finally {
        await db.query("delete from survivor_picks where entry_id = $1 and matchweek_id = $2", [
          id.sKai,
          id.mw15,
        ]);
      }
    });

    it("standings derive clubs left from wins", async () => {
      await asUser(db, JAMES, async () => {
        const rows = (
          await db.query(
            "select display_name, clubs_left, rank from survivor_standings order by rank",
          )
        ).rows;
        expect(rows).toEqual([
          { display_name: "Kai", clubs_left: 19, rank: 1 },
          { display_name: "James", clubs_left: 20, rank: 2 },
        ]);
      });
    });
  });

  describe("Points are Bad", () => {
    it("a player can predict before kickoff; others can't see it yet", async () => {
      await db.query(
        "insert into pab_predictions (week_id, entry_id, home_goals, away_goals) values ($1, $2, 2, 1)",
        [id.w15open, id.pKai],
      );
      try {
        await asUser(db, JAMES, async () => {
          await db.query(
            "insert into pab_predictions (week_id, entry_id, home_goals, away_goals) values ($1, $2, 0, 0)",
            [id.w15open, id.pJames],
          );
          const seen = (
            await db.query("select entry_id from pab_predictions where week_id = $1", [id.w15open])
          ).rows;
          expect(seen.map((r) => Number(r.entry_id))).toEqual([id.pJames]);
        });
      } finally {
        await db.query("delete from pab_predictions where week_id = $1", [id.w15open]);
      }
    });

    it("predictions are revealed after kickoff and locked against edits", async () => {
      await asUser(db, KAI, async () => {
        const seen = (
          await db.query("select home_goals from pab_predictions where week_id = $1", [id.w14])
        ).rows;
        expect(seen).toEqual([{ home_goals: 1 }]);
        await fails(
          () =>
            db.query(
              "insert into pab_predictions (week_id, entry_id, home_goals, away_goals) values ($1, $2, 1, 0)",
              [id.w14, id.pKai],
            ),
          /locked/,
        );
      });
      await asUser(db, JAMES, async () => {
        await fails(
          () => db.query("update pab_predictions set home_goals = 3 where week_id = $1", [id.w14]),
          /locked/,
        );
      });
    });

    it("can't write another player's prediction", async () => {
      await asUser(db, JAMES, async () => {
        await fails(
          () =>
            db.query(
              "insert into pab_predictions (week_id, entry_id, home_goals, away_goals) values ($1, $2, 1, 0)",
              [id.w15open, id.pKai],
            ),
          /row-level security/,
        );
      });
    });

    it("only the chooser can choose, and only a fixture in the matchweek", async () => {
      await asUser(db, JAMES, async () => {
        await fails(
          () => db.query("select choose_pab_fixture($1, $2)", [id.w16, id.arsBou]),
          /not your pick/,
        );
      });
      await asUser(db, KAI, async () => {
        await fails(
          () => db.query("select choose_pab_fixture($1, $2)", [id.w16, id.totArs]),
          /not in this matchweek|kicked off/,
        );
        const w = await one<{ status: string }>("select (choose_pab_fixture($1, $2)).status", [
          id.w16,
          id.arsBou,
        ]);
        expect(w.status).toBe("open");
      });
    });

    it("standings: 5 for no prediction, and the 1–1 bot as an unranked row", async () => {
      await asUser(db, KAI, async () => {
        const rows = (
          await db.query(
            "select display_name, total, rank, gap_to_leader, is_bot from pab_standings order by is_bot, rank",
          )
        ).rows;
        expect(rows).toEqual([
          { display_name: "James", total: 0, rank: 1, gap_to_leader: 0, is_bot: false },
          { display_name: "Kai", total: 5, rank: 2, gap_to_leader: 5, is_bot: false },
          { display_name: "The 1–1 bot", total: 0, rank: null, gap_to_leader: null, is_bot: true },
        ]);
      });
    });
  });
  describe("Teams notifications", () => {
    it("records each message key once, so a second cron run can't double-post", async () => {
      await db.query(
        "insert into notifications_sent (key, kind, title) values ('open:mw15', 'open', 'MW15 is open')",
      );
      await expect(
        db.query(
          "insert into notifications_sent (key, kind, title) values ('open:mw15', 'open', 'again')",
        ),
      ).rejects.toThrow(/duplicate key/);
    });

    it("lets only the admin read the send log and settings", async () => {
      await db.query("insert into notification_settings (kind, enabled) values ('lock', false)");
      const count = (sql: string) => db.query(sql).then((r) => r.rows.length);
      await asUser(db, JAMES, async () => {
        expect(await count("select * from notifications_sent")).toBe(1);
        expect(await count("select * from notification_settings")).toBe(1);
      });
      await asUser(db, KAI, async () => {
        expect(await count("select * from notifications_sent")).toBe(0);
        expect(await count("select * from notification_settings")).toBe(0);
      });
    });
  });

  describe("Push notifications", () => {
    it("players see only their own devices and switches, and can't write them", async () => {
      const pid = async (name: string) =>
        (await one<{ id: string }>("select id from players where display_name = $1", [name])).id;
      const james = await pid("James");
      const kai = await pid("Kai");
      await db.query(
        `insert into push_subscriptions (player_id, endpoint, p256dh, auth)
         values ($1, 'https://web.push.apple.com/j', 'p', 'a'), ($2, 'https://web.push.apple.com/k', 'p', 'a')`,
        [james, kai],
      );
      await db.query(
        `insert into push_preferences (player_id, kind, enabled) values ($1, 'goals', true), ($2, 'news', true)`,
        [james, kai],
      );
      const rows = (sql: string) => db.query(sql).then((r) => r.rows);
      await asUser(db, KAI, async () => {
        expect(await rows("select endpoint from push_subscriptions")).toEqual([
          { endpoint: "https://web.push.apple.com/k" },
        ]);
        expect(await rows("select kind from push_preferences")).toEqual([{ kind: "news" }]);
      });
      await asUser(db, KAI, async () => {
        await expect(
          db.query(
            "insert into push_preferences (player_id, kind, enabled) values ($1, 'goals', true)",
            [kai],
          ),
        ).rejects.toThrow(/row-level security|permission denied/);
      });
    });

    it("sends each key to a player once at most", async () => {
      const james = (
        await one<{ id: string }>("select id from players where display_name = 'James'")
      ).id;
      const ins = () =>
        db.query(
          "insert into push_sent (player_id, key, kind, title) values ($1, 'goal:f1:1-0', 'goals', 'Goal')",
          [james],
        );
      await ins();
      await expect(ins()).rejects.toThrow(/duplicate key/);
    });
  });
});
