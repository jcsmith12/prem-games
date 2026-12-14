import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import { getClubs, getCurrentMatchweek, getFixtures, hasKickedOff } from "@/lib/data/league";
import { getSurvivorPicks, getSurvivorStandings } from "@/lib/data/survivor";
import { formatDay, formatKickoff, LEAGUE_ZONES } from "@/lib/time";
import { ComingSoon, SectionTitle } from "@/components/ui";
import { Notice, ordinal } from "@/components/ui-extra";
import { PickBoard, type BoardFixture } from "@/components/survivor/pick-board";

export const metadata = { title: "Survivor · Prem Games" };

const PT = LEAGUE_ZONES.PT;

export default function SurvivorPage() {
  return (
    <Suspense fallback={<div className="rounded-card bg-surface h-64 animate-pulse" />}>
      <Survivor />
    </Suspense>
  );
}

async function Survivor() {
  // Start the league data alongside the sign-in check, not after it: each
  // database round trip is a wait the person sees after tapping.
  const mwP = getCurrentMatchweek();
  const data = Promise.all([
    mwP,
    mwP.then((m) => (m ? getFixtures(m.id) : [])),
    getSurvivorStandings(),
    getSurvivorPicks(),
    getClubs(),
  ]);
  const session = await getSession();
  if (session.kind !== "member") {
    return (
      <ComingSoon title="Survivor">
        Pick a club to win each matchweek and tick off all 20. Sign in to play.
      </ComingSoon>
    );
  }
  const me = session.player;
  const [mw, fixtures, standings, picks, clubs] = await data;
  const entryId = standings.find((s) => s.playerId === me.id)?.entryId ?? null;
  if (!entryId) {
    return (
      <Notice title="Not in Survivor">
        You&apos;re not in Survivor this season. Ask the league admin if you&apos;d like to join.
      </Notice>
    );
  }
  if (!mw)
    return (
      <Notice title="No matchweek yet">Fixtures haven&apos;t loaded yet. Check back soon.</Notice>
    );

  const myPicks = picks.filter((p) => p.entryId === entryId);
  const tickedIds = new Set(myPicks.filter((p) => p.outcome === "win").map((p) => p.clubId));
  const current = myPicks.find((p) => p.matchweekId === mw.id) ?? null;
  const anyStarted = hasKickedOff(mw.firstKickoff);
  // Each Survivor pick locks at its own club's kickoff.
  const startedIds = new Set(fixtures.filter((f) => hasKickedOff(f.kickoff)).map((f) => f.id));
  const lastKickoff = fixtures.at(-1)?.kickoff ?? null;
  const myRow = standings.find((s) => s.entryId === entryId);
  const clubsLeft = myRow?.clubsLeft ?? 20 - tickedIds.size;
  const rank = myRow?.rank ?? standings.length;
  const tied = standings.filter((s) => s.rank === rank).length > 1;
  const next = standings.find((s) => s.clubsLeft > clubsLeft);
  const lead = next ? next.clubsLeft - clubsLeft : 0;
  const clubName = new Map(clubs.map((c) => [c.id, c.name]));

  const board: BoardFixture[] = fixtures.map((f) => ({
    id: f.id,
    day: formatDay(new Date(f.kickoff), PT),
    time: formatKickoff(new Date(f.kickoff), PT),
    started: startedIds.has(f.id),
    home: { id: f.home.id, name: f.home.name, color: f.home.color, used: tickedIds.has(f.home.id) },
    away: { id: f.away.id, name: f.away.name, color: f.away.color, used: tickedIds.has(f.away.id) },
  }));

  const myGame = current ? fixtures.find((f) => f.id === current.fixtureId) : undefined;
  const lockAt = myGame?.kickoff ?? (anyStarted ? lastKickoff : null);
  const lockLabel = lockAt
    ? `${hasKickedOff(lockAt) ? "Locked" : "Locks"} ${new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: PT }).format(new Date(lockAt))} ${formatKickoff(new Date(lockAt), PT)} PT`
    : "Locks at your club's kickoff";

  // Other players' picks show one game at a time, once that game kicks off (RLS).
  const pickThisWeek = new Map(
    picks.filter((p) => p.matchweekId === mw.id).map((p) => [p.entryId, p]),
  );

  return (
    <>
      <section className="rounded-card border-line bg-surface border p-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-muted text-xs font-semibold tracking-[0.08em] uppercase">
              Teams left
            </div>
            <div className="font-display mt-1.5 text-[84px] leading-[0.9] font-extrabold">
              {clubsLeft}
              <span className="text-muted text-[28px]"> / 20</span>
            </div>
          </div>
          <div className="text-right">
            <span className="bg-accent text-bg inline-block rounded-full px-2.5 py-1.5 text-xs font-bold">
              {tied ? "=" : ""}
              {ordinal(rank)} of {standings.length}
            </span>
            <div className="text-muted mt-2.5 text-xs">Matchweek {mw.number}</div>
            <div className="text-muted text-xs">{lockLabel}</div>
          </div>
        </div>
        <div className="mt-[18px] grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[3px]" aria-hidden>
          {Array.from({ length: 20 }, (_, i) => (
            <div
              key={i}
              className={`h-[22px] rounded-[3px] ${i < 20 - clubsLeft ? "bg-accent" : "bg-line"}`}
            />
          ))}
        </div>
        <div className="text-muted mt-2 text-xs">
          {20 - clubsLeft} ticked off
          {rank === 1 && next && !tied
            ? ` · ${lead} ahead of ${standings
                .filter((s) => s.clubsLeft === next.clubsLeft)
                .map((s) => s.name)
                .join(" & ")}`
            : ""}
        </div>
      </section>

      <PickBoard
        matchweekId={mw.id}
        matchweekNumber={mw.number}
        fixtures={board}
        initialClubId={current?.clubId ?? null}
      />

      <div className="mt-7 mb-2.5">
        <SectionTitle>Table</SectionTitle>
      </div>
      <div className="border-line bg-surface rounded-2xl border px-4 py-1.5">
        {standings.map((s, i) => {
          const mine = s.entryId === entryId;
          const prev = standings[i - 1];
          const p = pickThisWeek.get(s.entryId);
          return (
            <div
              key={s.entryId}
              className="border-surface-2 grid grid-cols-[22px_70px_minmax(0,1fr)_28px] items-center gap-2.5 border-b py-2.5 last:border-0"
            >
              <div className="text-muted text-[13px] font-semibold">
                {prev && prev.rank === s.rank ? "=" : s.rank}
              </div>
              <div className={`truncate text-sm ${mine ? "text-accent font-bold" : "font-medium"}`}>
                {s.name}
              </div>
              <div className="min-w-0">
                <div className="bg-line h-1.5 overflow-hidden rounded-[3px]">
                  <div
                    className={`h-full ${mine ? "bg-accent" : "bg-faint"}`}
                    style={{ width: `${(s.ticked / 20) * 100}%` }}
                  />
                </div>
                {p && (p.entryId === entryId || startedIds.has(p.fixtureId)) ? (
                  <div className="text-muted mt-1 truncate text-[11px]">
                    MW{mw.number}: {clubName.get(p.clubId)}
                  </div>
                ) : null}
              </div>
              <div className="font-display text-right text-xl font-bold">{s.clubsLeft}</div>
            </div>
          );
        })}
      </div>
      <p className="text-muted mt-2.5 text-xs leading-relaxed">
        Fewest clubs left wins. A club is ticked off once it wins for you; after a draw or loss you
        can pick it again. Each pick locks when that club&apos;s game kicks off, and everyone&apos;s
        picks show here as their games start.
      </p>
    </>
  );
}
