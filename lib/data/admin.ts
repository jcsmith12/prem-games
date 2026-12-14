import "server-only";
import { createAdminClient } from "../supabase/admin";

/**
 * Data for /admin. Reads with the service role (emails are hidden from normal
 * users), so callers must check getAdmin() first.
 */
type ClubRow = { code: string; name: string };

export interface AdminFixture {
  id: number;
  kickoff: string;
  status: string;
  home: ClubRow & { id: number };
  away: ClubRow & { id: number };
  homeGoals: number | null;
  awayGoals: number | null;
  overridden: boolean;
}

export interface AdminPlayer {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  signedIn: boolean;
  survivorEntryId: number | null;
  pabEntryId: number | null;
  rotationOrder: number | null;
}

export interface AdminData {
  season: { id: number; label: string };
  matchweeks: { id: number; number: number; status: string; firstKickoff: string | null }[];
  current: { id: number; number: number; status: string; firstKickoff: string | null } | null;
  shown: { id: number; number: number } | null;
  fixtures: AdminFixture[];
  currentFixtures: AdminFixture[];
  players: AdminPlayer[];
  pabWeek: {
    id: number;
    weekNumber: number;
    status: string;
    chooserEntryId: number;
    fixtureId: number | null;
    predictions: number;
  } | null;
  survivorPicks: { entryId: number; clubCode: string }[];
  predictions: { entryId: number; home: number; away: number }[];
  /** The matchweek the Picks section enters for (?mw=, default the current one). */
  picks: {
    matchweek: { id: number; number: number; status: string };
    fixtures: AdminFixture[];
    pabWeek: { id: number; weekNumber: number; status: string; fixtureId: number | null } | null;
    survivorPicks: { entryId: number; clubCode: string }[];
    predictions: { entryId: number; home: number; away: number }[];
  } | null;
  log: { at: string; action: string; target: string; actor: string | null }[];
  teams: {
    connected: boolean;
    enabled: Record<string, boolean>;
    sends: { at: string; title: string; status: string; attempts: number; error: string | null }[];
  };
}

const FIXTURE_COLS =
  "id, kickoff, status, home_goals, away_goals, result_overridden, home:clubs!fixtures_home_club_id_fkey(id, code, name), away:clubs!fixtures_away_club_id_fkey(id, code, name)";
type FixtureDb = {
  id: number;
  kickoff: string;
  status: string;
  home_goals: number | null;
  away_goals: number | null;
  result_overridden: boolean;
  home: { id: number; code: string; name: string };
  away: { id: number; code: string; name: string };
};
const toFixture = (f: FixtureDb): AdminFixture => ({
  id: f.id,
  kickoff: f.kickoff,
  status: f.status,
  home: f.home,
  away: f.away,
  homeGoals: f.home_goals,
  awayGoals: f.away_goals,
  overridden: f.result_overridden,
});

export async function getAdminData(mwNumber?: number): Promise<AdminData | null> {
  const db = createAdminClient();
  const { data: season } = await db
    .from("seasons")
    .select("id, label")
    .eq("is_current", true)
    .maybeSingle();
  if (!season) return null;
  const s = season as { id: number; label: string };

  const { data: mws } = await db
    .from("matchweeks")
    .select("id, number, status, first_kickoff")
    .eq("season_id", s.id)
    .order("number");
  const matchweeks = ((mws ?? []) as { id: number; number: number; status: string; first_kickoff: string | null }[]).map(
    (m) => ({ id: m.id, number: m.number, status: m.status, firstKickoff: m.first_kickoff }),
  );
  const current = matchweeks.find((m) => m.status !== "complete") ?? matchweeks.at(-1) ?? null;
  // Results default to the last matchweek that has started.
  const started = matchweeks.filter((m) => m.status === "locked" || m.status === "complete");
  const shown =
    (mwNumber && matchweeks.find((m) => m.number === mwNumber)) || started.at(-1) || current;

  const fixturesFor = async (id: number | undefined) => {
    if (!id) return [];
    const { data } = await db
      .from("fixtures")
      .select(FIXTURE_COLS)
      .eq("matchweek_id", id)
      .order("kickoff")
      .order("id");
    return ((data ?? []) as unknown as FixtureDb[]).map(toFixture);
  };

  const [settingsRes, sendsRes] = await Promise.all([
    db.from("notification_settings").select("kind, enabled"),
    db
      .from("notifications_sent")
      .select("created_at, title, status, attempts, error")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const settings = (settingsRes.data ?? []) as { kind: string; enabled: boolean }[];

  const [fixtures, currentFixtures, playersRes, survRes, pabRes, weekRes, logRes] =
    await Promise.all([
      fixturesFor(shown?.id),
      fixturesFor(current?.id),
      db.from("players").select("id, display_name, email, is_admin, auth_user_id").order("display_name"),
      db.from("survivor_entries").select("id, player_id").eq("season_id", s.id),
      db.from("pab_entries").select("id, player_id, rotation_order").eq("season_id", s.id),
      current
        ? db
            .from("pab_weeks")
            .select("id, week_number, status, chooser_entry_id, fixture_id")
            .eq("season_id", s.id)
            .eq("matchweek_id", current.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      db
        .from("audit_log")
        .select("at, action, target, actor:players(display_name)")
        .order("at", { ascending: false })
        .limit(50),
    ]);

  const surv = (survRes.data ?? []) as { id: number; player_id: string }[];
  const pab = (pabRes.data ?? []) as { id: number; player_id: string; rotation_order: number }[];
  const players = (
    (playersRes.data ?? []) as {
      id: string;
      display_name: string;
      email: string;
      is_admin: boolean;
      auth_user_id: string | null;
    }[]
  ).map((p) => {
    const pe = pab.find((e) => e.player_id === p.id);
    return {
      id: p.id,
      name: p.display_name,
      email: p.email,
      isAdmin: p.is_admin,
      signedIn: p.auth_user_id != null,
      survivorEntryId: surv.find((e) => e.player_id === p.id)?.id ?? null,
      pabEntryId: pe?.id ?? null,
      rotationOrder: pe?.rotation_order ?? null,
    };
  });

  const w = weekRes.data as {
    id: number;
    week_number: number;
    status: string;
    chooser_entry_id: number;
    fixture_id: number | null;
  } | null;

  const [picksRes, predsRes] = await Promise.all([
    current
      ? db
          .from("survivor_picks")
          .select("entry_id, clubs(code)")
          .eq("matchweek_id", current.id)
      : Promise.resolve({ data: [] }),
    w
      ? db.from("pab_predictions").select("entry_id, home_goals, away_goals").eq("week_id", w.id)
      : Promise.resolve({ data: [] }),
  ]);
  const predictions = ((predsRes.data ?? []) as { entry_id: number; home_goals: number; away_goals: number }[]).map(
    (p) => ({ entryId: p.entry_id, home: p.home_goals, away: p.away_goals }),
  );

  // Picks can be entered for any matchweek (catching up from the old sheet).
  const target = (mwNumber && matchweeks.find((m) => m.number === mwNumber)) || current;
  let picks: AdminData["picks"] = null;
  if (target) {
    const same = target.id === current?.id;
    const [tFixtures, tWeekRes, tPicksRes] = await Promise.all([
      same ? currentFixtures : fixturesFor(target.id),
      same
        ? Promise.resolve({ data: w })
        : db
            .from("pab_weeks")
            .select("id, week_number, status, chooser_entry_id, fixture_id")
            .eq("season_id", s.id)
            .eq("matchweek_id", target.id)
            .maybeSingle(),
      same
        ? Promise.resolve({ data: picksRes.data })
        : db.from("survivor_picks").select("entry_id, clubs(code)").eq("matchweek_id", target.id),
    ]);
    const tw = tWeekRes.data as typeof w;
    const tPreds = same
      ? predictions
      : tw
        ? (
            ((await db
              .from("pab_predictions")
              .select("entry_id, home_goals, away_goals")
              .eq("week_id", tw.id)).data ?? []) as { entry_id: number; home_goals: number; away_goals: number }[]
          ).map((p) => ({ entryId: p.entry_id, home: p.home_goals, away: p.away_goals }))
        : [];
    picks = {
      matchweek: { id: target.id, number: target.number, status: target.status },
      fixtures: tFixtures,
      pabWeek: tw
        ? { id: tw.id, weekNumber: tw.week_number, status: tw.status, fixtureId: tw.fixture_id }
        : null,
      survivorPicks: ((tPicksRes.data ?? []) as unknown as { entry_id: number; clubs: { code: string } }[]).map(
        (p) => ({ entryId: p.entry_id, clubCode: p.clubs.code }),
      ),
      predictions: tPreds,
    };
  }

  return {
    season: s,
    picks,
    matchweeks,
    current,
    shown: shown ? { id: shown.id, number: shown.number } : null,
    fixtures,
    currentFixtures,
    players,
    pabWeek: w
      ? {
          id: w.id,
          weekNumber: w.week_number,
          status: w.status,
          chooserEntryId: w.chooser_entry_id,
          fixtureId: w.fixture_id,
          predictions: predictions.length,
        }
      : null,
    survivorPicks: ((picksRes.data ?? []) as unknown as { entry_id: number; clubs: { code: string } }[]).map(
      (p) => ({ entryId: p.entry_id, clubCode: p.clubs.code }),
    ),
    predictions,
    log: ((logRes.data ?? []) as unknown as {
      at: string;
      action: string;
      target: string;
      actor: { display_name: string } | null;
    }[]).map((l) => ({ at: l.at, action: l.action, target: l.target, actor: l.actor?.display_name ?? null })),
    teams: {
      connected: Boolean(process.env.TEAMS_WEBHOOK_URL),
      enabled: Object.fromEntries(settings.map((r) => [r.kind, r.enabled])),
      sends: ((sendsRes.data ?? []) as { created_at: string; title: string; status: string; attempts: number; error: string | null }[]).map(
        (r) => ({ at: r.created_at, title: r.title, status: r.status, attempts: r.attempts, error: r.error }),
      ),
    },
  };
}
