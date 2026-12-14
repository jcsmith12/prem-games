"use client";

import { useState } from "react";
import type { LeagueZone } from "@/lib/time";

export interface ZoneView {
  subtitle: string | null;
  list: React.ReactNode;
}

/** PT/UK switch for the fixture list. Both versions arrive with the page, so it flips at once. */
export function ZoneSwitch({
  initial,
  title,
  views,
}: {
  initial: LeagueZone;
  title: React.ReactNode;
  views: Record<LeagueZone, ZoneView>;
}) {
  const [zone, setZone] = useState<LeagueZone>(initial);
  const view = views[zone];
  return (
    <>
      <div className="flex items-end justify-between">
        <div>
          {title}
          {view.subtitle && <div className="text-muted text-sm">{view.subtitle}</div>}
        </div>
        <div role="group" aria-label="Time zone" className="bg-surface flex gap-1 rounded-full p-1">
          {(["PT", "UK"] as const).map((z) => (
            <button
              key={z}
              type="button"
              aria-pressed={z === zone}
              onClick={() => {
                setZone(z);
                // Keep the choice in the address, so a refresh shows the same zone.
                window.history.replaceState(null, "", `?tz=${z}`);
              }}
              className={
                "flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-xs font-bold " +
                (z === zone ? "bg-accent text-bg" : "text-muted")
              }
            >
              {z}
            </button>
          ))}
        </div>
      </div>
      {view.list}
    </>
  );
}
