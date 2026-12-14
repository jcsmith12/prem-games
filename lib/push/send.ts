import "server-only";
import { sendNotification, WebPushError } from "web-push";
import { siteUrl } from "../notify/run";

export interface Device {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  /** Same tag replaces the earlier notification (e.g. a game's goal alerts). */
  tag?: string;
}

export interface Vapid {
  subject: string;
  publicKey: string;
  privateKey: string;
}

/** VAPID keys from the environment, or null when push isn't set up yet. */
export function vapidConfig(): Vapid | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  // Apple requires a mailto: or https: subject; the site's own URL will do.
  return { subject: process.env.VAPID_SUBJECT || siteUrl(), publicKey, privateKey };
}

export type SendResult = "ok" | "gone" | "failed";

/** One push to one device. "gone" means the device unsubscribed: delete it. */
export async function sendToDevice(
  vapid: Vapid,
  device: Device,
  payload: PushPayload,
  opts: { ttl: number; urgent: boolean },
): Promise<SendResult> {
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(payload),
      {
        vapidDetails: vapid,
        TTL: opts.ttl,
        urgency: opts.urgent ? "high" : "normal",
        timeout: 10_000,
      },
    );
    return "ok";
  } catch (e) {
    if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) return "gone";
    console.error(
      "push failed",
      e instanceof WebPushError ? `${e.statusCode} ${e.body}` : e instanceof Error ? e.message : e,
    );
    return "failed";
  }
}
