"use client";

import { useState, useTransition } from "react";
import { chooseFixture } from "@/app/(games)/actions";

export function ChooseFixture({
  weekId,
  label,
  options,
}: {
  weekId: number;
  label: string;
  options: { id: number; label: string; when: string }[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <section className="border-line bg-surface overflow-hidden rounded-[20px] border">
      <div className="border-line flex items-center justify-between border-b px-[18px] py-3.5">
        <div className="text-muted text-xs font-semibold tracking-[0.08em] uppercase">{label}</div>
        <div className="text-accent text-xs font-semibold">You choose the game</div>
      </div>
      <div className="flex flex-col gap-2 px-[18px] py-4">
        <p className="text-muted mb-1 text-xs">
          It&apos;s your turn in the rotation. Choose the fixture everyone predicts this week.
        </p>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            disabled={pending}
            onClick={() => {
              setChosen(o.id);
              start(async () => {
                setError(null);
                const r = await chooseFixture(weekId, o.id);
                if (!r.ok) setError(r.message);
              });
            }}
            className="rounded-btn border-line bg-surface-2 flex min-h-[52px] items-center justify-between gap-3 border px-3.5 text-left text-sm font-semibold"
          >
            <span>{o.label}</span>
            <small className="text-muted font-medium whitespace-nowrap">
              {pending && chosen === o.id ? "Saving…" : o.when}
            </small>
          </button>
        ))}
        {options.length === 0 ? (
          <p className="text-muted text-sm">Every game has kicked off. The admin will pick one.</p>
        ) : null}
        <p role="status" aria-live="polite" className="text-sm text-red-300">
          {error}
        </p>
      </div>
    </section>
  );
}
