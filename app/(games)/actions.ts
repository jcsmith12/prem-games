"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; message: string };

const friendly = (msg: string) =>
  /locked/i.test(msg)
    ? "That's locked now: the deadline has passed."
    : /ticked off/i.test(msg)
      ? "That club has already won for you, so it's ticked off."
      : /not your pick/i.test(msg)
        ? "It's not your turn to choose this week."
        : /kicked off/i.test(msg)
          ? "That game has already kicked off."
          : "Something went wrong. Please try again.";

async function member() {
  const s = await getSession();
  return s.kind === "member" ? s.player : null;
}

/** Survivor: make or change this matchweek's pick (DB enforces the lock). */
export async function savePick(matchweekId: number, clubId: number): Promise<ActionResult> {
  if (![matchweekId, clubId].every(Number.isInteger))
    return { ok: false, message: "Something went wrong. Please try again." };
  const db = await createClient();
  // The sign-in check and the fixture lookup don't depend on each other.
  const [me, { data: fixture }] = await Promise.all([
    member(),
    db
      .from("fixtures")
      .select("id")
      .eq("matchweek_id", matchweekId)
      .or(`home_club_id.eq.${clubId},away_club_id.eq.${clubId}`)
      .maybeSingle(),
  ]);
  if (!me) return { ok: false, message: "Please sign in again." };
  if (!fixture) return { ok: false, message: "That club doesn't play this matchweek." };

  const { data: entry } = await db
    .from("survivor_entries")
    .select("id")
    .eq("player_id", me.id)
    .maybeSingle();
  if (!entry) return { ok: false, message: "You're not in Survivor this season." };

  const { error } = await db.from("survivor_picks").upsert(
    {
      entry_id: (entry as { id: number }).id,
      matchweek_id: matchweekId,
      club_id: clubId,
      fixture_id: (fixture as { id: number }).id,
    },
    { onConflict: "entry_id,matchweek_id" },
  );
  if (error) return { ok: false, message: friendly(error.message) };
  revalidatePath("/survivor");
  revalidatePath("/fixtures");
  return { ok: true };
}

/** Points are Bad: the week's chooser picks the fixture. */
export async function chooseFixture(weekId: number, fixtureId: number): Promise<ActionResult> {
  if (!(await member())) return { ok: false, message: "Please sign in again." };
  const db = await createClient();
  const { error } = await db.rpc("choose_pab_fixture", {
    p_week_id: weekId,
    p_fixture_id: fixtureId,
  });
  if (error) return { ok: false, message: friendly(error.message) };
  revalidatePath("/points");
  revalidatePath("/fixtures");
  return { ok: true };
}

/** Points are Bad: submit or change a prediction (DB enforces the lock). */
export async function savePrediction(
  weekId: number,
  home: number,
  away: number,
): Promise<ActionResult> {
  const me = await member();
  if (!me) return { ok: false, message: "Please sign in again." };
  if (![home, away].every((g) => Number.isInteger(g) && g >= 0 && g <= 9)) {
    return { ok: false, message: "Scores go from 0 to 9." };
  }
  const db = await createClient();
  const { data: entry } = await db
    .from("pab_entries")
    .select("id")
    .eq("player_id", me.id)
    .maybeSingle();
  if (!entry) return { ok: false, message: "You're not in Points are Bad this season." };

  const { error } = await db.from("pab_predictions").upsert(
    {
      week_id: weekId,
      entry_id: (entry as { id: number }).id,
      home_goals: home,
      away_goals: away,
    },
    { onConflict: "week_id,entry_id" },
  );
  if (error) return { ok: false, message: friendly(error.message) };
  revalidatePath("/points");
  return { ok: true };
}
