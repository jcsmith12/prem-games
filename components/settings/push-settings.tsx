"use client";

import { useEffect, useState, useTransition } from "react";
import {
  removeDevice,
  saveDevice,
  sendTestPush,
  setPushKind,
  type BrowserSubscription,
  type SettingsResult,
} from "@/app/(games)/settings/actions";
import { PUSH_KINDS, type PushKind } from "@/lib/push/kinds";
import { Card } from "@/components/ui";

const btn =
  "rounded-btn min-h-11 px-4 text-sm font-bold disabled:opacity-50 disabled:cursor-default";
const primary = `${btn} bg-accent text-bg`;
const ghost = `${btn} border-line bg-surface-2 text-text border`;

type DeviceState =
  | "checking"
  | "no-key" // server isn't set up yet
  | "needs-install" // iPhone/iPad in a Safari tab
  | "unsupported"
  | "blocked"
  | "off"
  | "on";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const asJson = (s: PushSubscription) => s.toJSON() as unknown as BrowserSubscription;

export function PushSettings(props: {
  vapidKey: string | null;
  prefs: Record<PushKind, boolean>;
  devices: number;
}) {
  const [state, setState] = useState<DeviceState>("checking");
  const [msg, setMsg] = useState<SettingsResult | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: DeviceState;
      if (!props.vapidKey) next = "no-key";
      else if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      )
        next = isIos() && !isStandalone() ? "needs-install" : "unsupported";
      else if (Notification.permission === "denied") next = "blocked";
      else {
        const reg = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        const sub = await reg.pushManager.getSubscription();
        // Keep the server's copy fresh (browsers can rotate subscriptions).
        if (sub) await saveDevice(asJson(sub), navigator.userAgent);
        next = sub ? "on" : "off";
      }
      if (!cancelled) setState(next);
    })().catch(() => !cancelled && setState("unsupported"));
    return () => {
      cancelled = true;
    };
  }, [props.vapidKey]);

  const turnOn = () =>
    start(async () => {
      setMsg(null);
      // Ask straight from the tap: iPhones only allow the prompt from a user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(props.vapidKey!),
          }));
        const r = await saveDevice(asJson(sub), navigator.userAgent);
        setMsg(r.ok ? { ok: true, message: "Notifications are on for this device." } : r);
        if (r.ok) setState("on");
      } catch {
        setMsg({ ok: false, message: "This device wouldn't turn notifications on." });
      }
    });

  const turnOff = () =>
    start(async () => {
      setMsg(null);
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        setMsg(await removeDevice(sub.endpoint));
        await sub.unsubscribe();
      }
      setState("off");
    });

  const test = () =>
    start(async () => {
      setMsg(null);
      setMsg(await sendTestPush());
    });

  return (
    <>
      <Card className="mt-3">
        <DeviceStatus state={state} />
        <div className="mt-3 flex flex-col gap-2">
          {state === "off" && (
            <button className={primary} disabled={pending} onClick={turnOn}>
              {pending ? "Turning on…" : "Turn on notifications on this device"}
            </button>
          )}
          {state === "on" && (
            <>
              <button className={ghost} disabled={pending} onClick={test}>
                {pending ? "Sending…" : "Send me a test"}
              </button>
              <button className={ghost} disabled={pending} onClick={turnOff}>
                Turn off on this device
              </button>
            </>
          )}
        </div>
        {msg?.message && (
          <p role="status" className={`mt-2 text-xs ${msg.ok ? "text-accent" : "text-[#FF7A6B]"}`}>
            {msg.message}
          </p>
        )}
        <p className="text-muted mt-3 text-xs">
          {props.devices === 0
            ? "No devices are turned on yet."
            : `${props.devices} device${props.devices === 1 ? "" : "s"} turned on. The switches below apply to all of them.`}
        </p>
      </Card>

      <Card className="mt-3">
        <ul>
          {PUSH_KINDS.map((k) => (
            <KindToggle
              key={k.kind}
              kind={k.kind}
              label={k.label}
              detail={k.detail}
              enabled={props.prefs[k.kind]}
            />
          ))}
        </ul>
      </Card>
    </>
  );
}

function DeviceStatus({ state }: { state: DeviceState }) {
  const text: Record<DeviceState, { title: string; body: string }> = {
    checking: { title: "This device", body: "Checking…" },
    "no-key": {
      title: "Coming soon",
      body: "Notifications aren't switched on for the league yet.",
    },
    "needs-install": {
      title: "Add to Home Screen first",
      body: "On iPhone, notifications only work from the home-screen app. In Safari tap Share, then Add to Home Screen, open Prem Games from there and come back to Settings.",
    },
    unsupported: {
      title: "Not available here",
      body: "This browser can't receive notifications. On iPhone, use the home-screen app (iOS 16.4 or later).",
    },
    blocked: {
      title: "Notifications are blocked",
      body: "You said no earlier. On iPhone go to Settings › Notifications › Prem Games and allow them, then reopen the app.",
    },
    off: { title: "Off on this device", body: "Turn them on to get the ones you choose below." },
    on: { title: "On for this device", body: "You'll get the types switched on below." },
  };
  const t = text[state];
  return (
    <>
      <div className="text-sm font-bold">{t.title}</div>
      <p className="text-muted mt-1 text-sm">{t.body}</p>
    </>
  );
}

function KindToggle(props: { kind: PushKind; label: string; detail: string; enabled: boolean }) {
  const [on, setOn] = useState(props.enabled);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const flip = () =>
    start(async () => {
      const next = !on;
      setOn(next);
      setError(null);
      const r = await setPushKind(props.kind, next);
      if (!r.ok) {
        setOn(!next);
        setError(r.message);
      }
    });
  return (
    <li className="border-surface-2 border-b py-3 first:pt-0 last:border-0 last:pb-0">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <div className="text-sm font-semibold">{props.label}</div>
          <div className="text-muted mt-0.5 text-xs">{props.detail}</div>
        </div>
        <button
          role="switch"
          aria-checked={on}
          aria-label={props.label}
          disabled={pending}
          onClick={flip}
          className={`relative h-7 w-12 flex-none rounded-full ${on ? "bg-accent" : "bg-line"}`}
        >
          <span
            className={`absolute top-[3px] size-[22px] rounded-full ${on ? "bg-bg left-[23px]" : "bg-muted left-[3px]"}`}
          />
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-[#FF7A6B]">{error}</p>}
    </li>
  );
}
