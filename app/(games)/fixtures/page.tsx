import { Suspense } from "react";
import { CLUBS } from "@/lib/clubs";
import { MW15_FIXTURES } from "@/lib/sample/mw15";
import { getSession } from "@/lib/auth";
import { getCurrentMatchweek, getFixtures } from "@/lib/data/league";
import { getSurvivorPicks, getSurvivorStandings } from "@/lib/data/survivor";
import { getPabWeeks } from "@/lib/data/pab";
import type { ClubCode } from "@/lib/clubs";
import { dayKey, formatDay, formatKickoff, LEAGUE_ZONES, type LeagueZone } from "@/lib/time";
import { ClubDot, Pill, SectionTitle } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";
import { ZoneSwitch, type ZoneView } from "@/components/zone-switch";

interface Row {
  key: string;
  kickoff: string;
  status: string;
  home: ClubCode;
  away: ClubCode;
  homeGoals: number | null;
  awayGoals: number | null;
  tags: string[];
}

const LIVE = new Set(["IN_PLAY", "PAUSED"]);

async function loadRows(): Promise<{ title: string; rows: Row[]; live: boolean }> {
  // League data loads alongside the sign-in check (see Survivor).
  const mwP = getCurrentMatchweek();
  const data = Promise.all([
    mwP,
    mwP.then((m) => (m ? getFixtures(m.id) : [])),
    getSurvivorStandings(),
    getSurvivorPicks(),
    getPabWeeks(),
  ]);
  const session = await getSession();
  if (session.kind !== "member") {
    return {
      title: "Matchweek 15",
      live: false,
      rows: MW15_FIXTURES.map((f) => ({
        key: f.home,
        kickoff: f.kickoff,
        status: "SCHEDULED",
        home: f.home,
        away: f.away,
        homeGoals: null,
        awayGoals: null,
        tags: [],
      })),
    };
  }
  const [mw, fixtures, standings, picks, weeks] = await data;
  if (!mw) return { title: "Fixtures", rows: [], live: true };
  const entryId = standings.find((s) => s.playerId === session.player.id)?.entryId;
  const myPick = picks.find((p) => p.entryId === entryId && p.matchweekId === mw.id);
  const pabFixtureIds = new Set(weeks.map((w) => w.fixtureId).filter((id) => id !== null));
  return {
    title: `Matchweek ${mw.number}`,
    live: true,
    rows: fixtures.map((f) => {
      const tags: string[] = [];
      if (myPick && myPick.fixtureId === f.id) tags.push("Your Survivor pick");
      if (pabFixtureIds.has(f.id)) tags.push("Points are Bad");
      return {
        key: String(f.id),
        kickoff: f.kickoff,
        status: f.status,
        home: f.home.code,
        away: f.away.code,
        homeGoals: f.homeGoals,
        awayGoals: f.awayGoals,
        tags,
      };
    }),
  };
}

export const metadata = { title: "Fixtures · Prem Games" };

export default function FixturesPage({ searchParams }: PageProps<"/fixtures">) {
  return (
    <Suspense fallback={<FixturesSkeleton />}>
      <Fixtures searchParams={searchParams} />
    </Suspense>
  );
}

function FixturesSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading fixtures" className="flex flex-col gap-2.5">
      <div className="rounded-btn bg-surface h-10 w-48 animate-pulse" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="bg-surface h-[74px] animate-pulse rounded-[14px]" />
      ))}
    </div>
  );
}

async function Fixtures({ searchParams }: Pick<PageProps<"/fixtures">, "searchParams">) {
  const data = loadRows();
  const { tz } = await searchParams;
  const zone: LeagueZone = tz === "UK" ? "UK" : "PT";
  const { title, rows, live } = await data;
  const anyLive = rows.some((r) => LIVE.has(r.status));
  const zones = ["PT", "UK"] as const;

  // Both time zones are rendered here, so the PT/UK switch flips instantly
  // on the phone instead of asking the server again.
  return (
    <>
      {anyLive && <LiveRefresh />}
      <ZoneSwitch
        initial={zone}
        title={<SectionTitle>{title}</SectionTitle>}
        views={
          Object.fromEntries(zones.map((z) => [z, schedule(rows, z)])) as Record<
            LeagueZone,
            ZoneView
          >
        }
      />

      <p className="text-muted mt-6 text-xs">
        Kickoffs can move for TV.{" "}
        {live
          ? "Scores update every few minutes while games are on."
          : "Sample data: sign in to see live fixtures."}
      </p>
    </>
  );
}

function schedule(rows: Row[], zone: LeagueZone): ZoneView {
  const timeZone = LEAGUE_ZONES[zone];
  const days = new Map<string, { label: string; games: Row[] }>();
  for (const f of rows) {
    const k = new Date(f.kickoff);
    const key = dayKey(k, timeZone);
    if (!days.has(key)) days.set(key, { label: formatDay(k, timeZone), games: [] });
    days.get(key)!.games.push(f);
  }
  const subtitle =
    rows.length > 0
      ? `${formatDay(new Date(rows[0].kickoff), timeZone)}${days.size > 1 ? ` – ${[...days.values()].at(-1)!.label}` : ""}`
      : null;
  const list = (
    <>
      {[...days.values()].map((d) => (
        <div key={d.label}>
          <div className="text-muted mt-5 mb-2 text-xs font-bold tracking-[0.08em] uppercase">
            {d.label}
          </div>
          <ul className="flex flex-col gap-2.5">
            {d.games.map((f) => (
              <li
                key={f.key}
                className="border-line bg-surface grid grid-cols-[64px_1fr] items-center gap-3 rounded-[14px] border px-4 py-3"
              >
                <div>
                  {f.status === "FINISHED" ? (
                    <div className="font-display text-xl font-bold">FT</div>
                  ) : LIVE.has(f.status) ? (
                    <div className="font-display text-accent text-xl font-bold">
                      {f.status === "PAUSED" ? "HT" : "Live"}
                    </div>
                  ) : f.status === "POSTPONED" ? (
                    <div className="font-display text-muted text-base font-bold">P–P</div>
                  ) : (
                    <>
                      <div className="font-display text-xl font-bold">
                        {formatKickoff(new Date(f.kickoff), timeZone)}
                      </div>
                      <div className="text-faint text-[11px]">{zone}</div>
                    </>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 text-sm font-semibold">
                  {(
                    [
                      [f.home, f.homeGoals],
                      [f.away, f.awayGoals],
                    ] as const
                  ).map(([c, goals]) => (
                    <span key={c} className="flex items-center gap-2">
                      <ClubDot code={c} />
                      <span className="flex-1">{CLUBS[c].name}</span>
                      {goals !== null && (
                        <span className="font-display text-lg font-bold">{goals}</span>
                      )}
                    </span>
                  ))}
                  {f.tags.length > 0 && (
                    <span className="flex flex-wrap gap-1.5">
                      {f.tags.map((t) => (
                        <Pill key={t}>{t}</Pill>
                      ))}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
  return { subtitle, list };
}
