import "server-only";
import { createClient } from "../supabase/server";
import { withDefaults, type PushKind } from "../push/kinds";

export interface PushSettingsData {
  prefs: Record<PushKind, boolean>;
  devices: number;
}

/** The signed-in player's switches and device count (RLS: own rows only). */
export async function getPushSettings(): Promise<PushSettingsData> {
  const supabase = await createClient();
  const [prefs, devices] = await Promise.all([
    supabase.from("push_preferences").select("kind, enabled"),
    supabase.from("push_subscriptions").select("id", { count: "exact", head: true }),
  ]);
  return {
    prefs: withDefaults((prefs.data as { kind: string; enabled: boolean }[] | null) ?? []),
    devices: devices.count ?? 0,
  };
}
