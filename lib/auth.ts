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
 * signed-in user's email matches a row in `players`, claim_player() links it.
 */
export const getSession = cache(async (): Promise<Session> => {
  if (!supabaseConfigured()) return { kind: "demo" };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { kind: "signed-out" };

  const { data: player, error } = await supabase.rpc("claim_player");
  if (error || !player) return { kind: "not-member", email: data.user.email ?? null };
  const p = player as { id: string; display_name: string; is_admin: boolean };
  return { kind: "member", player: { id: p.id, displayName: p.display_name, isAdmin: p.is_admin } };
});

export function initials(name: string): string {
  return name.slice(0, 2).toUpperCase();
}
