import { Card } from "./ui";

export function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <div className="font-display text-2xl font-extrabold uppercase">{title}</div>
      <p className="text-muted mt-2 text-sm">{children}</p>
    </Card>
  );
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
