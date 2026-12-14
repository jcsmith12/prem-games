import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createFootballDataClient } from "@/lib/football-data/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { runSync, type SyncScope } from "@/lib/sync/run";
import { runNotifications } from "@/lib/notify/run";
import { runPush } from "@/lib/push/run";

export const maxDuration = 300;

/**
 * Called by Supabase pg_cron (see supabase/migrations/*_cron.sql):
 *   every 5 min   → ?scope=auto  (polls the matchweek in play, if any)
 *   daily 03:00   → ?scope=full  (whole season: reschedules, postponements)
 * Authorised by a bearer secret that lives in Supabase Vault, so nobody has to
 * copy it around. CRON_SECRET in the env is accepted too, for manual runs.
 */
export async function POST(request: NextRequest) {
  const db = createAdminClient();
  const auth = request.headers.get("authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const { data: vaultSecret } = await db.rpc("cron_secret");
  const allowed = [vaultSecret, process.env.CRON_SECRET].filter(
    (s): s is string => typeof s === "string" && s.length >= 32,
  );
  if (!given || !allowed.some((s) => safeEqual(s, given))) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token)
    return NextResponse.json({ error: "FOOTBALL_DATA_TOKEN is not set" }, { status: 500 });

  const scope: SyncScope = request.nextUrl.searchParams.get("scope") === "full" ? "full" : "auto";
  try {
    const report = await runSync(db, createFootballDataClient({ token }), scope);
    if (report.problems.length) console.warn("sync problems", report.problems);
    // Teams messages and phone pushes go out after scoring; they never fail the sync.
    const notifications = await runNotifications(db);
    const push = await runPush(db);
    return NextResponse.json({ ...report, notifications, push });
  } catch (e) {
    console.error("sync failed", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "sync failed" }, { status: 502 });
  }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
