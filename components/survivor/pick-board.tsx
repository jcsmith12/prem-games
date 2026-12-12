"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { savePick } from "@/app/(games)/actions";

export interface BoardClub {
  id: number;
  name: string;
  color: string;
  used: boolean;
}
export interface BoardFixture {
  id: number;
  day: string;
  time: string;
  /** The game has kicked off: neither club can be picked any more. */
  started: boolean;
  home: BoardClub;
  away: BoardClub;
}

export function PickBoard({
  matchweekId,
  matchweekNumber,
  fixtures,
  initialClubId,
}: {
  matchweekId: number;
  matchweekNumber: number;
  fixtures: BoardFixture[];
  initialClubId: number | null;
}) {
  const [saved, setSaved] = useState<number | null>(initialClubId);
  const [sel, setSel] = useState<number | null>(initialClubId);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const days: { label: string; games: BoardFixture[] }[] = [];
  for (const f of fixtures) {
    const d =
      days.at(-1)?.label === f.day
        ? days.at(-1)!
        : (days.push({ label: f.day, games: [] }), days.at(-1)!);
    d.games.push(f);
  }
  const fx = fixtures.find((f) => f.home.id === sel || f.away.id === sel);
  const me = fx && (fx.home.id === sel ? fx.home : fx.away);
  const opp = fx && (fx.home.id === sel ? fx.away : fx.home);
  const isSaved = sel !== null && sel === saved;
  // Each pick locks at its own game's kickoff: once your saved club's game
  // starts the pick is fixed; until then you can switch to any game not started.
  const savedGame = fixtures.find((f) => f.home.id === saved || f.away.id === saved);
  const allStarted = fixtures.length > 0 && fixtures.every((f) => f.started);
  const locked = Boolean(savedGame?.started) || allStarted;

  const lockIn = () => {
    if (sel === null) return;
    setError(null);
    start(async () => {
      const r = await savePick(matchweekId, sel);
      if (r.ok) setSaved(sel);
      else setError(r.message);
    });
  };

  const club = (c: BoardClub, started: boolean) => {
    const on = sel === c.id;
    const cls = on
      ? "border-accent bg-accent text-bg"
      : c.used
        ? "border-dashed border-line text-faint"
        : started
          ? "border-line bg-surface text-faint"
          : "border-line bg-surface text-text";
    return (
      <button
        type="button"
        disabled={c.used || started || locked}
        aria-pressed={on}
        aria-label={
          c.used
            ? `${c.name}, already ticked off`
            : started
              ? `${c.name}, game has started`
              : c.name
        }
        onClick={() => {
          setSel(c.id);
          setError(null);
        }}
        className={`rounded-btn flex min-h-12 items-center gap-2 border px-3 text-left text-sm font-semibold ${cls}`}
      >
        <span
          className="size-2.5 flex-none rounded-full"
          style={{
            background: c.used ? "#2A3644" : c.color,
            boxShadow: on ? "0 0 0 2px #0B0F14" : undefined,
          }}
        />
        <span className={`truncate ${c.used ? "line-through" : ""}`}>{c.name}</span>
      </button>
    );
  };

  return (
    <>
      <div className="mt-[26px] mb-2.5 flex items-baseline justify-between">
        <h2 className="font-display text-[26px] font-bold tracking-[0.02em] uppercase">
          {locked ? "This week's games" : "Pick a winner"}
        </h2>
        <Link href="/fixtures" className="text-accent py-2 text-xs font-semibold">
          Full schedule
        </Link>
      </div>
      {days.map((d) => (
        <div key={d.label}>
          <div className="text-muted mt-3.5 mb-2 text-xs font-bold tracking-[0.08em] uppercase">
            {d.label}
          </div>
          <div className="flex flex-col gap-2.5">
            {d.games.map((f) => (
              <div key={f.id}>
                <div className="text-muted mb-1 ml-0.5 text-xs">
                  {f.time} PT{f.started ? " · Started" : ""}
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_28px_minmax(0,1fr)] items-center gap-1.5">
                  {club(f.home, f.started)}
                  <div className="text-faint text-center text-[11px] font-bold">v</div>
                  {club(f.away, f.started)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="border-line bg-bg fixed inset-x-0 bottom-0 z-10 border-t">
        <div className="mx-auto flex max-w-[480px] items-center gap-3 px-5 pt-3.5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="min-w-0 flex-1">
            <div className="text-muted text-xs" role="status" aria-live="polite">
              {error ??
                (locked
                  ? `Locked for MW${matchweekNumber}`
                  : isSaved
                    ? `Locked in for MW${matchweekNumber} · you can change it until ${savedGame?.time ?? "kickoff"} PT`
                    : sel
                      ? "Your pick"
                      : "No pick yet")}
            </div>
            <div className="truncate text-base font-bold">
              {me && opp
                ? `${me.name} to beat ${opp.name}`
                : locked
                  ? "No pick this week"
                  : "Tap a team above"}
            </div>
          </div>
          <button
            type="button"
            onClick={lockIn}
            disabled={locked || sel === null || isSaved || pending}
            className={`rounded-btn min-h-12 flex-none px-[22px] text-[15px] font-bold ${
              isSaved || locked
                ? "bg-surface-2 text-accent"
                : sel
                  ? "bg-accent text-bg"
                  : "bg-surface-2 text-faint"
            }`}
          >
            {pending ? "Saving…" : isSaved || (locked && saved) ? "Locked ✓" : "Lock in"}
          </button>
        </div>
      </div>
    </>
  );
}
