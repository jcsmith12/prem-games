import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NOTIFY_KINDS, toTeamsPayload, type Card, type NotifyKind } from "./cards";
import {
  planNotifications,
  type Snapshot,
  type SnapshotFixture,
  type SnapshotPabWeek,
} from "./plan";
import { sendToTeams } from "./teams";

export interface NotifyReport {
  due: number;
  sent: number;
  failed: number;
  skipped: string | null;
}

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

export function siteUrl(): string {
  const u =
    process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "https://prem-games.vercel.app");
  return u.replace(/\/$/, "");
}

export async function enabledKinds(db: SupabaseClient): Promise<Record<NotifyKind, boolean>> {
  const rows = must(await db.from("notification_settings").select("kind, enabled"), "settings") as {
    kind: NotifyKind;
    enabled: boolean;
  }[];
  return Object.fromEntries(
    NOTIFY_KINDS.map(({ kind }) => [kind, rows.find((r) => r.kind === kind)?.enabled ?? true]),
  ) as Record<NotifyKind, boolean>;
}

/**
 * Post one card, recording it in notifications_sent first. The unique key
 * means a second run (or a parallel one) skips it.
 */
export async function postOnce(
  db: SupabaseClient,
  webhook: string,
  kind: string,
  key: string,
  card: Card,
): Promise<"sent" | "failed" | "duplicate"> {
  const { data, error } = await db
    .from("notifications_sent")
    .insert({ key, kind, title: card.title })
    .select("id")
    .maybeSingle();
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return "duplicate";
    throw new Error(`notifications_sent: ${error.message}`);
  }
  const id = (data as { id: number }).id;
  const res = await sendToTeams(webhook, toTeamsPayload(card));
  await db
    .from("notifications_sent")
    .update({
      status: res.ok ? "sent" : "failed",
      attempts: res.attempts,
      error: res.error ?? null,
      sent_at: res.ok ? new Date().toISOString() : null,
    })
    .eq("id", id);
  return res.ok ? "sent" : "failed";
}

type FixtureDb = {
  id: number;
  kickoff: string;
  status: string;
  home_goals: number | null;
  away_goals: number | null;
  home: { name: string };
  away: { name: string };
};
const FIXTURE_COLS =
  "id, kickoff, status, home_goals, away_goals, home:clubs!fixtures_home_club_id_fkey(name), away:clubs!fixtures_away_club_id_fkey(name)";
const toFixture = (f: FixtureDb): SnapshotFixture => ({
  id: f.id,
  status: f.status,
  home: f.home.name,
  away: f.away.name,
  kickoff: f.kickoff,
  homeGoals: f.home_goals,
  awayGoals: f.away_goals,
});

export async function loadSnapshot(db: SupabaseClient, now: Date): Promise<Snapshot> {
  const season = must(
    await db.from("seasons").select("id").eq("is_current", true).single(),
    "season",
  ) as { id: number };
  const mws = must(
    await db
      .from("matchweeks")
      .select("id, number, first_kickoff, status")
      .eq("season_id", season.id)
      .order("number"),
    "matchweeks",
  ) as {
    id: number;
    number: number;
    first_kickoff: string | null;
    status: NonNullable<Snapshot["current"]>["status"];
  }[];
  const cur = mws.find((m) => m.status !== "complete") ?? null;
  const prev = [...mws].reverse().find((m) => m.status === "complete") ?? null;

  const [survEntries, pabEntries, standings, pabStandings] = await Promise.all([
    db.from("survivor_entries").select("id, players(display_name)").eq("season_id", season.id),
    db
      .from("pab_entries")
      .select("id, players(display_name)")
      .eq("season_id", season.id)
      .order("rotation_order"),
    db
      .from("survivor_standings")
      .select("display_name, clubs_left")
      .eq("season_id", season.id)
      .order("clubs_left")
      .order("display_name"),
    db.from("pab_standings").select("display_name, total, is_bot").eq("season_id", season.id),
  ]);
  const surv = must(survEntries, "survivor entries") as unknown as {
    id: number;
    players: { display_name: string };
  }[];
  const pab = must(pabEntries, "pab entries") as unknown as {
    id: number;
    players: { display_name: string };
  }[];
  const pabRows = must(pabStandings, "pab standings") as {
    display_name: string;
    total: number;
    is_bot: boolean;
  }[];

  const pabWeekFor = async (mwId: number): Promise<SnapshotPabWeek | null> => {
    const w = must(
      await db
        .from("pab_weeks")
        .select("id, week_number, status, chooser_entry_id, fixture_id")
        .eq("season_id", season.id)
        .eq("matchweek_id", mwId)
        .maybeSingle(),
      "pab week",
    ) as {
      id: number;
      week_number: number;
      status: SnapshotPabWeek["status"];
      chooser_entry_id: number;
      fixture_id: number | null;
    } | null;
    if (!w) return null;
    const fixture = w.fixture_id
      ? toFixture(
          must(
            await db.from("fixtures").select(FIXTURE_COLS).eq("id", w.fixture_id).single(),
            "pab fixture",
          ) as unknown as FixtureDb,
        )
      : null;
    const preds = must(
      await db
        .from("pab_predictions")
        .select("entry_id, home_goals, away_goals")
        .eq("week_id", w.id),
      "predictions",
    ) as { entry_id: number; home_goals: number; away_goals: number }[];
    return {
      number: w.week_number,
      status: w.status,
      chooser: pab.find((e) => e.id === w.chooser_entry_id)?.players.display_name ?? "?",
      fixture,
      entries: pab.map((e) => {
        const p = preds.find((x) => x.entry_id === e.id);
        return {
          name: e.players.display_name,
          home: p?.home_goals ?? null,
          away: p?.away_goals ?? null,
        };
      }),
    };
  };

  let current: Snapshot["current"] = null;
  if (cur) {
    const picks = must(
      await db.from("survivor_picks").select("entry_id").eq("matchweek_id", cur.id),
      "picks",
    ) as { entry_id: number }[];
    current = {
      number: cur.number,
      firstKickoff: cur.first_kickoff,
      status: cur.status,
      survivorMissing: surv
        .filter((e) => !picks.some((p) => p.entry_id === e.id))
        .map((e) => e.players.display_name)
        .sort(),
      pab: await pabWeekFor(cur.id),
    };
  }
  let previous: Snapshot["previous"] = null;
  if (prev) {
    const fx = must(
      await db
        .from("fixtures")
        .select("kickoff")
        .eq("matchweek_id", prev.id)
        .order("kickoff", { ascending: false })
        .limit(1),
      "last kickoff",
    ) as { kickoff: string }[];
    const wins = must(
      await db
        .from("survivor_picks")
        .select("entry_id, clubs(name)")
        .eq("matchweek_id", prev.id)
        .eq("outcome", "win"),
      "wins",
    ) as unknown as { entry_id: number; clubs: { name: string } }[];
    previous = {
      number: prev.number,
      lastKickoff: fx[0]?.kickoff ?? prev.first_kickoff ?? now.toISOString(),
      ticked: wins
        .map((w) => ({
          name: surv.find((e) => e.id === w.entry_id)?.players.display_name ?? "?",
          club: w.clubs.name,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      pab: await pabWeekFor(prev.id),
    };
  }

  return {
    now,
    url: siteUrl(),
    current,
    previous,
    survivorTop: (
      must(standings, "survivor standings") as { display_name: string; clubs_left: number }[]
    ).map((r) => ({
      name: r.display_name,
      left: r.clubs_left,
    })),
    pabTop: pabRows
      .filter((r) => !r.is_bot)
      .sort((a, b) => a.total - b.total || a.display_name.localeCompare(b.display_name))
      .map((r) => ({ name: r.display_name, total: r.total })),
    pabBot: pabRows.find((r) => r.is_bot)?.total ?? 0,
    enabled: await enabledKinds(db),
  };
}

/** Run after each sync. Never throws: a failed notification must not block scoring. */
export async function runNotifications(
  db: SupabaseClient,
  now = new Date(),
): Promise<NotifyReport> {
  const report: NotifyReport = { due: 0, sent: 0, failed: 0, skipped: null };
  const webhook = process.env.TEAMS_WEBHOOK_URL;
  if (!webhook) return { ...report, skipped: "TEAMS_WEBHOOK_URL is not set" };
  try {
    const due = planNotifications(await loadSnapshot(db, now));
    report.due = due.length;
    for (const d of due) {
      const r = await postOnce(db, webhook, d.kind, d.key, d.card);
      if (r === "sent") report.sent++;
      if (r === "failed") report.failed++;
    }
  } catch (e) {
    console.error("notifications failed", e instanceof Error ? e.message : e);
    report.skipped = "error";
  }
  return report;
}
