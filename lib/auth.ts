import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { supabaseConfigured } from "./supabase/env";

export interface CurrentPlayer {
  id: string;
  displayName: string;
  isAdmin: boolean;
}

export type Session =
  | { kind: "demo" }
  | { kind: "signed-out" }
  | { kind: "not-member"; email: string | null }
  | { kind: "member"; player: CurrentPlayer };

/**
 * Who is looking at this request. Joining is automatic: the first time a
 * signed-in user's email matches a row in `players`, claim_player() links it
 * (sign-in also claims, so page data can load alongside this check).
 *
 * Speed: getClaims() checks the token's signature locally (no trip to the
 * Auth server when the project uses asymmetric signing keys), and runs at
 * the same time as claim_player(), which the database authorises itself
 * from the same token. One database round trip instead of two.
 */
export const getSession = cache(async (): Promise<Session> => {
  if (!supabaseConfigured()) return { kind: "demo" };
  const supabase = await createClient();
  const [{ data: claimsData }, { data: player, error }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("claim_player"),
  ]);
  const claims = claimsData?.claims;
  if (!claims) return { kind: "signed-out" };

  if (error || !player) return { kind: "not-member", email: claims.email ?? null };
  const p = player as { id: string; display_name: string; is_admin: boolean };
  return { kind: "member", player: { id: p.id, displayName: p.display_name, isAdmin: p.is_admin } };
});

export function initials(name: string): string {
  return name.slice(0, 2).toUpperCase();
}
