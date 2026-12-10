import { Suspense } from "react";
import Link from "next/link";
import { CLUBS } from "@/lib/clubs";
import { MW15_FIXTURES } from "@/lib/sample/mw15";
import { dayKey, formatDay, formatKickoff, LEAGUE_ZONES, type LeagueZone } from "@/lib/time";
import { ClubDot, SectionTitle } from "@/components/ui";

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
  const { tz } = await searchParams;
  const zone: LeagueZone = tz === "UK" ? "UK" : "PT";
  const timeZone = LEAGUE_ZONES[zone];

  const days = new Map<string, { label: string; games: typeof MW15_FIXTURES }>();
  for (const f of MW15_FIXTURES) {
    const k = new Date(f.kickoff);
    const key = dayKey(k, timeZone);
    if (!days.has(key)) days.set(key, { label: formatDay(k, timeZone), games: [] });
    days.get(key)!.games.push(f);
  }

  return (
    <>
      <div className="flex items-end justify-between">
        <div>
          <SectionTitle>Matchweek 15</SectionTitle>
          <div className="text-muted text-sm">12–14 Dec</div>
        </div>
        <div role="group" aria-label="Time zone" className="bg-surface flex gap-1 rounded-full p-1">
          {(["PT", "UK"] as const).map((z) => (
            <Link
              key={z}
              href={`/fixtures?tz=${z}`}
              aria-current={z === zone ? "true" : undefined}
              className={
                "flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-xs font-bold " +
                (z === zone ? "bg-accent text-bg" : "text-muted")
              }
            >
              {z}
            </Link>
          ))}
        </div>
      </div>

      {[...days.values()].map((d) => (
        <div key={d.label}>
          <div className="text-muted mt-5 mb-2 text-xs font-bold tracking-[0.08em] uppercase">
            {d.label}
          </div>
          <ul className="flex flex-col gap-2.5">
            {d.games.map((f) => (
              <li
                key={f.home}
                className="border-line bg-surface grid grid-cols-[64px_1fr] items-center gap-3 rounded-[14px] border px-4 py-3"
              >
                <div>
                  <div className="font-display text-xl font-bold">
                    {formatKickoff(new Date(f.kickoff), timeZone)}
                  </div>
                  <div className="text-faint text-[11px]">{zone}</div>
                </div>
                <div className="flex flex-col gap-1.5 text-sm font-semibold">
                  {[f.home, f.away].map((c) => (
                    <span key={c} className="flex items-center gap-2">
                      <ClubDot code={c} />
                      {CLUBS[c].name}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <p className="text-muted mt-6 text-xs">
        Kickoffs can move for TV. Sample data for now: live fixtures arrive with the data sync.
      </p>
    </>
  );
}
