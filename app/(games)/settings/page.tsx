import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import { getPushSettings } from "@/lib/data/push";
import { withDefaults } from "@/lib/push/kinds";
import { Card, SectionTitle } from "@/components/ui";
import { Notice } from "@/components/ui-extra";
import { PushSettings } from "@/components/settings/push-settings";

export const metadata = { title: "Settings · Prem Games" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="rounded-card bg-surface h-64 animate-pulse" />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const session = await getSession();
  if (session.kind !== "member" && session.kind !== "demo")
    return (
      <>
        <Notice title="Settings">Sign in with your league email to choose notifications.</Notice>
        <SignOut />
      </>
    );
  // Demo mode (no Supabase) shows the defaults so the screen can be checked locally.
  const data =
    session.kind === "member" ? await getPushSettings() : { prefs: withDefaults([]), devices: 0 };
  const name = session.kind === "member" ? session.player.displayName : "Demo";

  return (
    <>
      <h1 className="font-display text-[34px] leading-none font-extrabold uppercase">Settings</h1>
      <p className="text-muted mt-1 text-sm">Signed in as {name}.</p>

      <div className="mt-5">
        <SectionTitle>Notifications</SectionTitle>
        <PushSettings
          vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
          prefs={data.prefs}
          devices={data.devices}
        />
      </div>

      <SignOut />
    </>
  );
}

function SignOut() {
  return (
    <Card className="mt-6">
      <form action="/auth/signout" method="post">
        <button
          type="submit"
          className="rounded-btn border-line bg-surface-2 text-text min-h-11 w-full border px-4 text-sm font-bold"
        >
          Sign out
        </button>
      </form>
    </Card>
  );
}
