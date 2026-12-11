"use client";

import { useState, useTransition } from "react";
import { savePrediction } from "@/app/(games)/actions";

type Chip = { name: string; in: boolean; score: string | null };

const Arrow = ({ up }: { up: boolean }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    aria-hidden
  >
    <path d={up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
  </svg>
);

export function PredictCard(props: {
  weekId: number;
  label: string;
  home: string;
  away: string;
  kickoff: string;
  locked: boolean;
  initial: { home: number; away: number } | null;
  inCount: number;
  total: number;
  chips: Chip[];
}) {
  const [h, setH] = useState(props.initial?.home ?? 1);
  const [a, setA] = useState(props.initial?.away ?? 1);
  const [saved, setSaved] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isSaved = saved !== null && saved.home === h && saved.away === a;
  const verdict =
    h > a ? `${props.home} win by ${h - a}` : a > h ? `${props.away} win by ${a - h}` : "A draw";

  const side = (name: string, v: number, set: (n: number) => void) => (
    <div className="flex flex-col items-center gap-3">
      <div className="font-display min-h-[2.2em] text-center text-[22px] leading-tight font-bold uppercase">
        {name}
      </div>
      {!props.locked && (
        <button
          type="button"
          aria-label={`${name} plus one`}
          onClick={() => set(Math.min(9, v + 1))}
          className="rounded-btn border-line bg-surface-2 grid h-11 w-16 place-items-center border"
        >
          <Arrow up />
        </button>
      )}
      <div
        className="font-display text-accent text-[96px] leading-[0.85] font-extrabold"
        aria-live="polite"
      >
        {v}
      </div>
      {!props.locked && (
        <button
          type="button"
          aria-label={`${name} minus one`}
          onClick={() => set(Math.max(0, v - 1))}
          className="rounded-btn border-line bg-surface-2 grid h-11 w-16 place-items-center border"
        >
          <Arrow up={false} />
        </button>
      )}
    </div>
  );

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await savePrediction(props.weekId, h, a);
      if (r.ok) setSaved({ home: h, away: a });
      else setError(r.message);
    });

  const inCount = props.inCount + (saved && !props.initial ? 1 : 0);

  return (
    <>
      <section className="border-line bg-surface overflow-hidden rounded-[20px] border">
        <div className="border-line flex items-center justify-between border-b px-[18px] py-3.5">
          <div className="text-muted text-xs font-semibold tracking-[0.08em] uppercase">
            {props.label}
          </div>
          <div className="text-accent text-xs font-semibold">
            {props.locked ? "Kicked off" : `${inCount} of ${props.total} in`}
          </div>
        </div>
        {props.locked && !props.initial ? (
          <p className="text-muted px-[18px] pt-5 text-center text-sm">
            You didn&apos;t get a prediction in: 5 points this week.
          </p>
        ) : null}
        <div className="grid grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)] items-start gap-2 px-[18px] pt-[22px] pb-6">
          {side(props.home, h, (n) => setH(n))}
          <div
            className={`font-display text-faint text-center text-[40px] font-extrabold ${props.locked ? "pt-[60px]" : "pt-[118px]"}`}
          >
            –
          </div>
          {side(props.away, a, (n) => setA(n))}
        </div>
        <div className="px-[18px] pb-[18px]">
          <div className="text-muted text-center text-sm">{verdict}</div>
          <div className="mt-1.5 mb-3.5 text-center text-[13px] font-semibold">{props.kickoff}</div>
          {!props.locked && (
            <button
              type="button"
              onClick={submit}
              disabled={pending || isSaved}
              className={`min-h-[52px] w-full rounded-[14px] text-base font-bold ${isSaved ? "bg-surface-2 text-accent" : "bg-accent text-bg"}`}
            >
              {pending ? "Saving…" : isSaved ? "Prediction saved ✓" : `Submit ${h}–${a}`}
            </button>
          )}
          <p role="status" aria-live="polite" className="mt-2 text-center text-sm text-red-300">
            {error}
          </p>
        </div>
      </section>
      <div className="mt-3.5 flex flex-wrap gap-2">
        {props.chips.map((c) => {
          const on = c.in || (c.name === "You" && saved !== null);
          return (
            <div
              key={c.name}
              className={`border-line flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[13px] font-semibold ${on ? "bg-surface text-text" : "text-muted"}`}
            >
              <span className={`size-2 rounded-full ${on ? "bg-accent" : "bg-faint"}`} />
              {c.name}
              {c.score ? <span className="text-muted">{c.score}</span> : null}
            </div>
          );
        })}
      </div>
      <p className="text-muted mt-2 text-xs">
        {props.locked
          ? "Predictions are revealed now the game has kicked off."
          : "Predictions stay hidden until kickoff."}
      </p>
    </>
  );
}
