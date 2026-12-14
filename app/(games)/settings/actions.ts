"use server";

import { revalidatePath } from "next/cache";
import { getSession, type CurrentPlayer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPushEndpoint, isPushKind, type PushKind } from "@/lib/push/kinds";
import { deliver } from "@/lib/push/run";
import { vapidConfig } from "@/lib/push/send";
import { siteUrl } from "@/lib/notify/run";

export type SettingsResult = { ok: true; message?: string } | { ok: false; message: string };

export interface BrowserSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

async function asPlayer(
  fn: (db: ReturnType<typeof createAdminClient>, me: CurrentPlayer) => Promise<SettingsResult>,
): Promise<SettingsResult> {
  const s = await getSession();
  if (s.kind !== "member") return { ok: false, message: "Sign in first." };
  try {
    const res = await fn(createAdminClient(), s.player);
    revalidatePath("/settings");
    return res;
  } catch (e) {
    console.error("settings action failed", e instanceof Error ? e.message : e);
    return { ok: false, message: "That didn't save. Please try again." };
  }
}

const KEY = /^[A-Za-z0-9_-]{16,200}$/;

/** Remembers this device for the signed-in player (moves it if someone else had it). */
export async function saveDevice(sub: BrowserSubscription, userAgent: string) {
  return asPlayer(async (db, me) => {
    if (
      typeof sub?.endpoint !== "string" ||
      !isPushEndpoint(sub.endpoint) ||
      !KEY.test(sub.keys?.p256dh ?? "") ||
      !KEY.test(sub.keys?.auth ?? "")
    )
      return { ok: false, message: "This browser gave an unexpected subscription." };
    const { error } = await db.from("push_subscriptions").upsert(
      {
        player_id: me.id,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        user_agent: String(userAgent ?? "").slice(0, 300),
      },
      { onConflict: "endpoint" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });
}

export async function removeDevice(endpoint: string) {
  return asPlayer(async (db, me) => {
    const { error } = await db
      .from("push_subscriptions")
      .delete()
      .eq("player_id", me.id)
      .eq("endpoint", String(endpoint));
    if (error) throw new Error(error.message);
    return { ok: true, message: "Notifications are off on this device." };
  });
}

export async function setPushKind(kind: PushKind, enabled: boolean) {
  return asPlayer(async (db, me) => {
    if (!isPushKind(kind) || typeof enabled !== "boolean")
      return { ok: false, message: "Unknown notification type." };
    const { error } = await db
      .from("push_preferences")
      .upsert({ player_id: me.id, kind, enabled }, { onConflict: "player_id,kind" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
}

/** Sends a test to every device the signed-in player has turned on. */
export async function sendTestPush() {
  return asPlayer(async (db, me) => {
    const vapid = vapidConfig();
    if (!vapid) return { ok: false, message: "Push isn't set up on the server yet." };
    const { data, error } = await db
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("player_id", me.id);
    if (error) throw new Error(error.message);
    if (!data?.length) return { ok: false, message: "Turn notifications on first." };
    const delivered = await deliver(db, vapid, data, {
      key: "test",
      title: "Prem Games",
      body: `Notifications are working, ${me.displayName}.`,
      url: `${siteUrl()}/settings`,
      ttl: 600,
      urgent: true,
    });
    return delivered
      ? { ok: true, message: `Sent to ${delivered} device${delivered === 1 ? "" : "s"}.` }
      : { ok: false, message: "It didn't go through. Try turning notifications off and on." };
  });
}
