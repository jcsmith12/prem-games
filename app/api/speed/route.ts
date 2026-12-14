import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/env";

/**
 * Speed check, for signed-in people (the proxy sends others to /login).
 * Open /api/speed on the live site to see where the server runs, how far
 * away the database is, and whether sign-in checks need an extra trip.
 */
export async function GET() {
  await connection();
  const lines: string[] = [`Server region: ${process.env.VERCEL_REGION ?? "local"}`];
  if (!supabaseConfigured()) {
    lines.push("Supabase isn't configured here.");
    return text(lines);
  }
  const db = await createClient();

  let t = performance.now();
  const { data: claims } = await db.auth.getClaims();
  const claimsMs = performance.now() - t;
  const alg = claims?.header.alg ?? "unknown";
  lines.push(
    `Sign-in check: ${ms(claimsMs)} (token signed with ${alg}; ${
      alg === "HS256"
        ? "legacy key, so every screen asks Supabase Auth first"
        : "checked on the server, no extra trip"
    })`,
  );

  const trips: number[] = [];
  for (let i = 0; i < 5; i++) {
    t = performance.now();
    await db.from("seasons").select("id").limit(1);
    trips.push(performance.now() - t);
  }
  const median = [...trips].sort((a, b) => a - b)[2];
  lines.push(`Database round trips: ${trips.map(ms).join(", ")} (median ${ms(median)})`);
  lines.push(
    median < 30
      ? "Verdict: server and database are close together."
      : "Verdict: server and database look far apart. Set the Vercel function region to match the Supabase region.",
  );
  return text(lines);
}

const ms = (n: number) => `${Math.round(n)} ms`;
const text = (lines: string[]) =>
  new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
