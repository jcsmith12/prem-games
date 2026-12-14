"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/survivor", label: "Survivor" },
  { href: "/points", label: "Points are Bad" },
  { href: "/fixtures", label: "Fixtures" },
] as const;

export function TabBar() {
  const pathname = usePathname();
  return (
    <nav aria-label="Games" className="rounded-btn bg-surface mt-4 flex gap-1 p-1">
      {TABS.map((t) => {
        const active = pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={
              "relative flex min-h-11 flex-1 items-center justify-center overflow-hidden rounded-[9px] text-sm " +
              (active ? "bg-accent text-bg font-bold" : "text-muted hover:text-text font-semibold")
            }
          >
            <Pending />
            <span className="relative">{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Lights the tapped tab straight away if the next screen isn't ready yet. */
function Pending() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={
        "bg-accent/25 absolute inset-0 transition-opacity " +
        (pending ? "animate-pulse opacity-100" : "opacity-0")
      }
    />
  );
}
