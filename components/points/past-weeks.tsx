import type { PabHistoryWeek } from "@/lib/data/pab";
import { pabWeekRows } from "@/lib/scoring";
import { SectionTitle } from "@/components/ui";

/**
 * Every finished Points are Bad week, newest first. Each row opens to show the
 * chooser, the result, and everyone's prediction and points.
 */
export function PastWeeks({ weeks, myEntryId }: { weeks: PabHistoryWeek[]; myEntryId: number }) {
  if (!weeks.length) return null;
  return (
    <>
      <div className="mt-7 mb-2.5 flex items-baseline justify-between">
        <SectionTitle>Past weeks</SectionTitle>
        <div className="text-muted text-xs">Tap a week</div>
      </div>
      <div className="border-line bg-surface rounded-2xl border px-4 py-1">
        {weeks.map((w) => {
          const fx = w.fixture;
          const result =
            !w.void && fx && fx.homeGoals != null && fx.awayGoals != null
              ? { home: fx.homeGoals, away: fx.awayGoals }
              : null;
          const mine = w.predictions.find((p) => p.entryId === myEntryId);
          const rows = result ? pabWeekRows(w.predictions, result) : [];
          const myPts = rows.find((r) => !r.isBot && r.name === mine?.name)?.points;
          return (
            <details key={w.id} className="group border-surface-2 border-b last:border-0">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
                <span className="text-muted w-11 flex-none text-[13px] font-semibold">
                  Wk {w.weekNumber}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {fx
                      ? `${fx.home.shortName} ${result ? `${result.home}–${result.away}` : "v"} ${fx.away.shortName}`
                      : "No game"}
                  </span>
                  <span className="text-muted block truncate text-xs">
                    {w.chooserName}&apos;s pick{w.void ? " · void, no points" : ""}
                  </span>
                </span>
                {myPts != null && (
                  <span className="text-right">
                    <span className="font-display text-accent block text-xl leading-none font-bold">
                      {myPts}
                    </span>
                    <span className="text-muted text-[11px]">you</span>
                  </span>
                )}
                <span
                  aria-hidden
                  className="text-muted flex-none transition-transform group-open:rotate-90"
                >
                  ›
                </span>
              </summary>
              {w.void && !fx ? (
                <p className="text-muted pb-3 text-xs">
                  No game was played for this week, so nobody scored.
                </p>
              ) : w.void ? (
                <p className="text-muted pb-3 text-xs">
                  This week was void, so nobody scored. Predictions:{" "}
                  {w.predictions
                    .map(
                      (p) =>
                        `${p.name} ${p.prediction ? `${p.prediction.home}–${p.prediction.away}` : "none"}`,
                    )
                    .join(", ")}
                  .
                </p>
              ) : (
                <ul className="pb-2">
                  {rows.map((r) => {
                    const isMe = !r.isBot && r.name === mine?.name;
                    return (
                      <li
                        key={r.name}
                        className={`grid grid-cols-[minmax(0,1fr)_52px_32px] items-center gap-2 py-1.5 text-sm ${r.isBot ? "text-muted italic" : ""}`}
                      >
                        <span className={`truncate ${isMe ? "text-accent font-bold" : ""}`}>
                          {r.name}
                        </span>
                        <span className="text-muted text-right text-xs">
                          {r.prediction ? `${r.prediction.home}–${r.prediction.away}` : "none"}
                        </span>
                        <span className="font-display text-right text-lg font-bold">
                          {r.points}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </details>
          );
        })}
      </div>
    </>
  );
}
