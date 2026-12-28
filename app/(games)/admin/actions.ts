"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { rescore } from "@/lib/sync/rescore";
import { cards, NOTIFY_KINDS, type NotifyKind } from "@/lib/notify/cards";
import { postOnce, siteUrl } from "@/lib/notify/run";

export type AdminResult = { ok: true; message?: string } | { ok: false; message: string };

type Db = ReturnType<typeof createAdminClient>;

/** Runs an admin change: checks the caller, then refreshes every screen. */
async function asAdmin(
  fn: (
    db: Db,
    log: (action: string, target: string, before?: unknown, after?: unknown) => Promise<void>,
  ) => Promise<AdminResult>,
): Promise<AdminResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, message: "Only the league admin can do that." };
  const db = createAdminClient();
  const log = async (action: string, target: string, before?: unknown, after?: unknown) => {
    const { error } = await db.from("audit_log").insert({
      actor_player_id: admin.id,
      action,
      target,
      before: before ?? null,
      after: after ?? null,
    });
    if (error) throw new Error(`audit: ${error.message}`);
  };
  try {
    const res = await fn(db, log);
    for (const p of ["/admin", "/survivor", "/points", "/fixtures"]) revalidatePath(p);
    return res;
  } catch (e) {
    console.error("admin action failed", e instanceof Error ? e.message : e);
    return { ok: false, message: "That didn't save. Please try again." };
  }
}

const goals = (n: number) => Number.isInteger(n) && n >= 0 && n <= 20;

async function fixtureLabel(db: Db, id: number) {
  const { data } = await db
    .from("fixtures")
    .select(
      "home_goals, away_goals, status, result_overridden, home:clubs!fixtures_home_club_id_fkey(name), away:clubs!fixtures_away_club_id_fkey(name)",
    )
    .eq("id", id)
    .single();
  return data as unknown as {
    home_goals: number | null;
    away_goals: number | null;
    status: string;
    result_overridden: boolean;
    home: { name: string };
    away: { name: string };
  };
}

// ── Results ──────────────────────────────────────────────────────────────

/** Set a result by hand. The sync won't overwrite it until the override is cleared. */
export async function setResult(fixtureId: number, home: number, away: number) {
  if (!goals(home) || !goals(away))
    return { ok: false, message: "Scores must be 0 to 20." } as const;
  return asAdmin(async (db, log) => {
    const before = await fixtureLabel(db, fixtureId);
    const { error } = await db
      .from("fixtures")
      .update({ home_goals: home, away_goals: away, status: "FINISHED", result_overridden: true })
      .eq("id", fixtureId);
    if (error) throw new Error(error.message);
    await log(
      "result.override",
      `${before.home.name} ${home}–${away} ${before.away.name}`,
      { home: before.home_goals, away: before.away_goals, status: before.status },
      { home, away, status: "FINISHED" },
    );
    await rescore(db);
    return { ok: true, message: "Saved and re-scored." };
  });
}

/** Hand the result back to the data feed; the next sync refreshes it. */
export async function clearOverride(fixtureId: number) {
  return asAdmin(async (db, log) => {
    const before = await fixtureLabel(db, fixtureId);
    const { error } = await db
      .from("fixtures")
      .update({ result_overridden: false })
      .eq("id", fixtureId);
    if (error) throw new Error(error.message);
    await log("result.clear_override", `${before.home.name} v ${before.away.name}`);
    return { ok: true, message: "The data feed will update this at the next sync." };
  });
}

export async function rescoreNow() {
  return asAdmin(async (_db, log) => {
    const report = await rescore(_db);
    await log("rescore", "All matchweeks", null, {
      picksScored: report.picksScored,
      pabWeeksUpdated: report.pabWeeksUpdated,
    });
    return { ok: true, message: "Re-scored." };
  });
}

// ── Points are Bad week ──────────────────────────────────────────────────

async function weekRow(db: Db, weekId: number) {
  const { data } = await db
    .from("pab_weeks")
    .select("id, week_number, status, chooser_entry_id, fixture_id, matchweek_id")
    .eq("id", weekId)
    .single();
  return data as {
    id: number;
    week_number: number;
    status: string;
    chooser_entry_id: number;
    fixture_id: number | null;
    matchweek_id: number | null;
  };
}

export async function setChooser(weekId: number, entryId: number) {
  return asAdmin(async (db, log) => {
    const w = await weekRow(db, weekId);
    const { error } = await db
      .from("pab_weeks")
      .update({ chooser_entry_id: entryId })
      .eq("id", weekId);
    if (error) throw new Error(error.message);
    await log(
      "pab.chooser",
      `Week ${w.week_number}`,
      { entry: w.chooser_entry_id },
      { entry: entryId },
    );
    return { ok: true, message: "Chooser updated." };
  });
}

async function matchweekOver(db: Db, matchweekId: number | null) {
  if (matchweekId == null) return false;
  const { data } = await db.from("matchweeks").select("status").eq("id", matchweekId).single();
  return (data as { status: string } | null)?.status === "complete";
}

/**
 * Set or clear the week's game. Changing it clears predictions made for the old
 * game. Setting a game on a week that was void for having none brings it back.
 */
export async function setPabFixture(weekId: number, fixtureId: number | null) {
  return asAdmin(async (db, log) => {
    const w = await weekRow(db, weekId);
    if (fixtureId === w.fixture_id) return { ok: true };
    if (w.status === "void" && w.fixture_id != null)
      return { ok: false, message: "Undo the void first." };
    const over = await matchweekOver(db, w.matchweek_id);
    if (fixtureId != null) {
      const { data: f } = await db
        .from("fixtures")
        .select("matchweek_id, status")
        .eq("id", fixtureId)
        .single();
      const fx = f as { matchweek_id: number; status: string } | null;
      if (fx?.matchweek_id !== w.matchweek_id)
        return { ok: false, message: "Pick a game from this matchweek." };
      if (over && fx?.status !== "FINISHED")
        return { ok: false, message: "That game wasn't played. Pick one that was." };
    }
    const { count } = await db
      .from("pab_predictions")
      .delete({ count: "exact" })
      .eq("week_id", weekId);
    const { error } = await db
      .from("pab_weeks")
      .update({ fixture_id: fixtureId, status: fixtureId == null ? "awaiting_choice" : "open" })
      .eq("id", weekId);
    if (error) throw new Error(error.message);
    const label = fixtureId == null ? "cleared" : await fixtureLabel(db, fixtureId);
    await log(
      "pab.fixture",
      `Week ${w.week_number}: ${typeof label === "string" ? label : `${label.home.name} v ${label.away.name}`}`,
      { fixture: w.fixture_id, predictionsCleared: count ?? 0 },
      { fixture: fixtureId },
    );
    await rescore(db);
    if (over)
      return {
        ok: true,
        message:
          fixtureId == null
            ? `Game cleared, so week ${w.week_number} is void.`
            : `Week ${w.week_number} is scored. Enter anyone's prediction under Picks.`,
      };
    return {
      ok: true,
      message: count
        ? `Game changed. ${count} prediction${count === 1 ? "" : "s"} cleared.`
        : "Game set.",
    };
  });
}

export async function setWeekVoid(weekId: number, voided: boolean) {
  return asAdmin(async (db, log) => {
    const w = await weekRow(db, weekId);
    // With no game, a finished week would only be voided again by the next sync.
    if (!voided && w.fixture_id == null && (await matchweekOver(db, w.matchweek_id)))
      return { ok: false, message: "Choose a game to bring this week back." };
    const status = voided ? "void" : w.fixture_id == null ? "awaiting_choice" : "open";
    const { error } = await db.from("pab_weeks").update({ status }).eq("id", weekId);
    if (error) throw new Error(error.message);
    await log(
      voided ? "pab.void" : "pab.unvoid",
      `Week ${w.week_number}`,
      { status: w.status },
      { status },
    );
    if (!voided) await rescore(db);
    return { ok: true, message: voided ? `Week ${w.week_number} is void.` : "Void undone." };
  });
}

// ── Picks on someone's behalf ───────────────────────────────────────────

export async function enterSurvivorPick(playerId: string, matchweekId: number, clubId: number) {
  return asAdmin(async (db, log) => {
    const admin = (await getAdmin())!;
    const { data: entry } = await db
      .from("survivor_entries")
      .select("id, players(display_name)")
      .eq("player_id", playerId)
      .maybeSingle();
    if (!entry) return { ok: false, message: "They're not in Survivor." };
    const e = entry as unknown as { id: number; players: { display_name: string } };
    const { data: fixture } = await db
      .from("fixtures")
      .select("id")
      .eq("matchweek_id", matchweekId)
      .or(`home_club_id.eq.${clubId},away_club_id.eq.${clubId}`)
      .limit(1)
      .maybeSingle();
    if (!fixture) return { ok: false, message: "That club doesn't play this matchweek." };
    const { data: won } = await db
      .from("survivor_picks")
      .select("id")
      .eq("entry_id", e.id)
      .eq("club_id", clubId)
      .eq("outcome", "win")
      .neq("matchweek_id", matchweekId)
      .limit(1);
    if (won?.length) return { ok: false, message: "That club has already won for them." };
    const { data: club } = await db.from("clubs").select("name").eq("id", clubId).single();
    const { error } = await db.from("survivor_picks").upsert(
      {
        entry_id: e.id,
        matchweek_id: matchweekId,
        club_id: clubId,
        fixture_id: (fixture as { id: number }).id,
        entered_by: admin.id,
      },
      { onConflict: "entry_id,matchweek_id" },
    );
    if (error) throw new Error(error.message);
    await log("survivor.pick_for", `${e.players.display_name}: ${(club as { name: string }).name}`);
    await rescore(db);
    return { ok: true, message: `Saved for ${e.players.display_name}.` };
  });
}

export async function enterPrediction(
  playerId: string,
  weekId: number,
  home: number,
  away: number,
) {
  if (!goals(home) || !goals(away))
    return { ok: false, message: "Scores must be 0 to 20." } as const;
  return asAdmin(async (db, log) => {
    const admin = (await getAdmin())!;
    const { data: entry } = await db
      .from("pab_entries")
      .select("id, players(display_name)")
      .eq("player_id", playerId)
      .maybeSingle();
    if (!entry) return { ok: false, message: "They're not in Points are Bad." };
    const e = entry as unknown as { id: number; players: { display_name: string } };
    const w = await weekRow(db, weekId);
    if (w.fixture_id == null) return { ok: false, message: "No game chosen for this week yet." };
    const { error } = await db.from("pab_predictions").upsert(
      {
        week_id: weekId,
        entry_id: e.id,
        home_goals: home,
        away_goals: away,
        updated_at: new Date().toISOString(),
        entered_by: admin.id,
      },
      { onConflict: "week_id,entry_id" },
    );
    if (error) throw new Error(error.message);
    await log(
      "pab.prediction_for",
      `${e.players.display_name}: week ${w.week_number} ${home}–${away}`,
    );
    return { ok: true, message: `Saved for ${e.players.display_name}.` };
  });
}

// ── Players ──────────────────────────────────────────────────────────────

export async function addPlayer(name: string, email: string) {
  const n = name.trim();
  const em = email.trim().toLowerCase();
  if (!n || n.length > 40) return { ok: false, message: "Add a name (up to 40 letters)." } as const;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em))
    return { ok: false, message: "That email doesn't look right." } as const;
  return asAdmin(async (db, log) => {
    const { error } = await db.from("players").insert({ display_name: n, email: em });
    if (error) {
      if (/duplicate|unique/i.test(error.message))
        return { ok: false, message: "That name or email is already in the league." };
      throw new Error(error.message);
    }
    await log("player.add", n);
    return { ok: true, message: `${n} can now sign in.` };
  });
}

/** Add a player to a game, or take them out if they haven't played in it yet. */
export async function setMembership(playerId: string, game: "survivor" | "pab", on: boolean) {
  return asAdmin(async (db, log) => {
    const { data: season } = await db.from("seasons").select("id").eq("is_current", true).single();
    const seasonId = (season as { id: number }).id;
    const { data: p } = await db.from("players").select("display_name").eq("id", playerId).single();
    const name = (p as { display_name: string }).display_name;
    const table = game === "survivor" ? "survivor_entries" : "pab_entries";
    const label = game === "survivor" ? "Survivor" : "Points are Bad";

    if (on) {
      let row: Record<string, unknown> = { season_id: seasonId, player_id: playerId };
      if (game === "pab") {
        const { data: last } = await db
          .from("pab_entries")
          .select("rotation_order")
          .eq("season_id", seasonId)
          .order("rotation_order", { ascending: false })
          .limit(1);
        const next = ((last ?? []) as { rotation_order: number }[])[0]?.rotation_order ?? 0;
        row = { ...row, rotation_order: next + 1 };
      }
      const { error } = await db
        .from(table)
        .upsert(row, { onConflict: "season_id,player_id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
      await log("membership.add", `${name} → ${label}`);
      return { ok: true, message: `${name} is in ${label}.` };
    }

    const { data: entry } = await db
      .from(table)
      .select("id")
      .eq("season_id", seasonId)
      .eq("player_id", playerId)
      .maybeSingle();
    if (!entry) return { ok: true };
    const id = (entry as { id: number }).id;
    const played =
      game === "survivor"
        ? await db.from("survivor_picks").select("id").eq("entry_id", id).limit(1)
        : await db.from("pab_predictions").select("id").eq("entry_id", id).limit(1);
    const chose =
      game === "pab"
        ? await db.from("pab_weeks").select("id").eq("chooser_entry_id", id).limit(1)
        : { data: [] };
    if (played.data?.length || chose.data?.length)
      return {
        ok: false,
        message: `${name} has already played ${label} this season, so they stay in to keep the history.`,
      };
    const { error } = await db.from(table).delete().eq("id", id);
    if (error) throw new Error(error.message);
    await log("membership.remove", `${name} → ${label}`);
    return { ok: true, message: `${name} is out of ${label}.` };
  });
}

// ── Teams notifications ─────────────────────────────────────────────────

export async function setNotifyEnabled(kind: NotifyKind, enabled: boolean) {
  if (!NOTIFY_KINDS.some((k) => k.kind === kind))
    return { ok: false, message: "Unknown message type." } as const;
  return asAdmin(async (db, log) => {
    const { error } = await db.from("notification_settings").upsert({ kind, enabled });
    if (error) throw new Error(error.message);
    await log(
      "teams.toggle",
      `${NOTIFY_KINDS.find((k) => k.kind === kind)!.label} ${enabled ? "on" : "off"}`,
    );
    return { ok: true };
  });
}

export async function sendTestMessage() {
  return asAdmin(async (db, log) => {
    const webhook = process.env.TEAMS_WEBHOOK_URL;
    if (!webhook) return { ok: false, message: "Add TEAMS_WEBHOOK_URL in Vercel first." };
    const r = await postOnce(db, webhook, "test", `test:${Date.now()}`, cards.test(siteUrl()));
    await log("teams.test", r === "sent" ? "Test message sent" : "Test message failed");
    return r === "sent"
      ? { ok: true, message: "Sent. Check the Football chat." }
      : { ok: false, message: "Teams didn't accept it. Check the workflow link in Vercel." };
  });
}
