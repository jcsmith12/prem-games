import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSnapshot } from "../notify/run";
import type { Snapshot } from "../notify/plan";
import { withDefaults } from "./kinds";
import { planPush, type PushMessage, type PushPlayer, type PushSurvivorPick } from "./plan";
import { sendToDevice, vapidConfig, type Device, type Vapid } from "./send";

export interface PushReport {
  due: number;
  sent: number;
  failed: number;
  skipped: string | null;
}

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

type DeviceRow = Device & { player_id: string };

/** Sends one message to every device a player has, and drops dead devices. */
export async function deliver(
  db: SupabaseClient,
  vapid: Vapid,
  devices: readonly Device[],
  msg: Pick<PushMessage, "title" | "body" | "url" | "ttl" | "urgent" | "key">,
): Promise<number> {
  let delivered = 0;
  const tag = msg.key.startsWith("goal:") ? msg.key.split(":").slice(0, 2).join(":") : msg.key;
  for (const d of devices) {
    const r = await sendToDevice(
      vapid,
      d,
      { title: msg.title, body: msg.body, url: msg.url, tag },
      { ttl: msg.ttl, urgent: msg.urgent },
    );
    if (r === "ok") {
      delivered++;
      await db
        .from("push_subscriptions")
        .update({ last_success_at: new Date().toISOString() })
        .eq("id", d.id);
    }
    if (r === "gone") await db.from("push_subscriptions").delete().eq("id", d.id);
  }
  return delivered;
}

async function loadSurvivorPicks(db: SupabaseClient, team: Snapshot): Promise<PushSurvivorPick[]> {
  const numbers = [team.current?.number, team.previous?.number].filter(
    (n): n is number => n != null,
  );
  if (!numbers.length) return [];
  const season = must(
    await db.from("seasons").select("id").eq("is_current", true).single(),
    "season",
  ) as { id: number };
  const rows = must(
    await db
      .from("survivor_picks")
      .select(
        "outcome, matchweeks!inner(number, season_id), clubs(name), survivor_entries(players(display_name)), fixtures(id, kickoff, status, home_goals, away_goals, home:clubs!fixtures_home_club_id_fkey(name), away:clubs!fixtures_away_club_id_fkey(name))",
      )
      .eq("matchweeks.season_id", season.id)
      .in("matchweeks.number", numbers),
    "survivor picks",
  ) as unknown as {
    outcome: PushSurvivorPick["outcome"];
    matchweeks: { number: number };
    clubs: { name: string };
    survivor_entries: { players: { display_name: string } };
    fixtures: {
      id: number;
      kickoff: string;
      status: string;
      home_goals: number | null;
      away_goals: number | null;
      home: { name: string };
      away: { name: string };
    };
  }[];
  return rows.map((r) => ({
    name: r.survivor_entries.players.display_name,
    matchweek: r.matchweeks.number,
    club: r.clubs.name,
    outcome: r.outcome,
    fixture: {
      id: r.fixtures.id,
      status: r.fixtures.status,
      home: r.fixtures.home.name,
      away: r.fixtures.away.name,
      kickoff: r.fixtures.kickoff,
      homeGoals: r.fixtures.home_goals,
      awayGoals: r.fixtures.away_goals,
    },
  }));
}

/** Run after each sync, next to the Teams messages. Never throws. */
export async function runPush(db: SupabaseClient, now = new Date()): Promise<PushReport> {
  const report: PushReport = { due: 0, sent: 0, failed: 0, skipped: null };
  const vapid = vapidConfig();
  if (!vapid) return { ...report, skipped: "VAPID keys are not set" };
  try {
    const devices = must(
      await db.from("push_subscriptions").select("id, player_id, endpoint, p256dh, auth"),
      "devices",
    ) as DeviceRow[];
    if (!devices.length) return { ...report, skipped: "no devices" };

    const ids = [...new Set(devices.map((d) => d.player_id))];
    const [playersRes, prefsRes] = await Promise.all([
      db.from("players").select("id, display_name").in("id", ids),
      db.from("push_preferences").select("player_id, kind, enabled").in("player_id", ids),
    ]);
    const prefs = must(prefsRes, "push preferences") as {
      player_id: string;
      kind: string;
      enabled: boolean;
    }[];
    const players: PushPlayer[] = (
      must(playersRes, "players") as { id: string; display_name: string }[]
    ).map((p) => ({
      id: p.id,
      name: p.display_name,
      prefs: withDefaults(prefs.filter((r) => r.player_id === p.id)),
    }));

    const team = await loadSnapshot(db, now);
    const due = planPush({ team, players, survivorPicks: await loadSurvivorPicks(db, team) });
    // Skip what already went out (the insert below is the real guard).
    const since = new Date(now.getTime() - 4 * 86_400_000).toISOString();
    const done = new Set(
      (
        must(
          await db.from("push_sent").select("player_id, key").gte("created_at", since),
          "push_sent",
        ) as { player_id: string; key: string }[]
      ).map((r) => `${r.player_id} ${r.key}`),
    );
    const todo = due.filter((m) => !done.has(`${m.playerId} ${m.key}`));
    report.due = todo.length;

    for (const m of todo) {
      const mine = devices.filter((d) => d.player_id === m.playerId);
      // Claim the key first: a second (or parallel) run skips it.
      const { error } = await db.from("push_sent").insert({
        player_id: m.playerId,
        key: m.key,
        kind: m.kind,
        title: m.title,
        devices: mine.length,
      });
      if (error) {
        if (/duplicate|unique/i.test(error.message)) continue;
        throw new Error(`push_sent: ${error.message}`);
      }
      const delivered = await deliver(db, vapid, mine, m);
      await db.from("push_sent").update({ delivered }).eq("player_id", m.playerId).eq("key", m.key);
      if (delivered) report.sent++;
      else report.failed++;
    }
  } catch (e) {
    console.error("push failed", e instanceof Error ? e.message : e);
    report.skipped = "error";
  }
  return report;
}
