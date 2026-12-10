import type { ClubCode } from "@/lib/clubs";
import { CLUBS } from "@/lib/clubs";

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-card border-line bg-surface border p-5 ${className}`}>
      {children}
    </section>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-[26px] font-bold tracking-[0.02em] uppercase">{children}</h2>
  );
}

export function Pill({
  children,
  tone = "accent",
}: {
  children: React.ReactNode;
  tone?: "accent" | "info";
}) {
  const cls = tone === "accent" ? "bg-accent text-bg" : "bg-info text-bg";
  return (
    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>
      {children}
    </span>
  );
}

export function ClubDot({ code, used = false }: { code: ClubCode; used?: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2.5 flex-none rounded-full"
      style={{ background: used ? "#2A3644" : CLUBS[code].color }}
    />
  );
}

export function ComingSoon({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <div className="text-muted text-xs font-semibold tracking-[0.08em] uppercase">
        Coming next
      </div>
      <div className="font-display mt-2 text-3xl font-extrabold uppercase">{title}</div>
      <p className="text-muted mt-2 text-sm">{children}</p>
    </Card>
  );
}
