import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, initials } from "@/lib/auth";
import { Card } from "./ui";
import { TabBar } from "./tab-bar";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[480px] px-5 pb-28">
      <header className="flex items-center justify-between pt-5">
        <div className="font-display text-[22px] font-extrabold tracking-[0.04em] uppercase">
          Prem<span className="text-accent">Games</span>
        </div>
        <div className="flex items-center gap-2">
          <Suspense fallback={null}>
            <AdminLink />
          </Suspense>
          <Suspense fallback={<div className="bg-surface-2 size-9 rounded-full" />}>
            <Avatar />
          </Suspense>
        </div>
      </header>
      <TabBar />
      <main className="mt-5">
        <Suspense fallback={<ScreenSkeleton />}>
          <Gate>{children}</Gate>
        </Suspense>
      </main>
    </div>
  );
}

async function AdminLink() {
  const session = await getSession();
  if (session.kind !== "member" || !session.player.isAdmin) return null;
  return (
    <Link
      href="/admin"
      className="text-muted hover:text-text flex min-h-11 items-center px-2 text-xs font-semibold"
    >
      Admin
    </Link>
  );
}

async function Avatar() {
  const session = await getSession();
  const label = session.kind === "member" ? initials(session.player.displayName) : "?";
  return (
    <Link
      href="/settings"
      title="Settings"
      aria-label={`Settings${session.kind === "member" ? ` for ${session.player.displayName}` : ""}`}
      className="bg-surface-2 flex size-11 items-center justify-center rounded-full text-sm font-bold"
    >
      {label}
    </Link>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  switch (session.kind) {
    case "signed-out":
      redirect("/login");
    case "not-member":
      return (
        <Card>
          <div className="font-display text-2xl font-extrabold uppercase">Not on the list yet</div>
          <p className="text-muted mt-2 text-sm">
            {session.email ?? "This email"} isn&apos;t in the league. Ask the league admin to add
            you, then sign in again.
          </p>
          <form action="/auth/signout" method="post" className="mt-3">
            <button
              type="submit"
              className="rounded-btn border-line bg-surface-2 text-text min-h-11 border px-4 text-sm font-bold"
            >
              Sign out
            </button>
          </form>
        </Card>
      );
    case "demo":
      return (
        <>
          <p className="rounded-btn border-line text-muted mb-4 border px-3 py-2 text-xs">
            Demo mode: Supabase isn&apos;t configured, so this shows sample data.
          </p>
          {children}
        </>
      );
    case "member":
      return children;
  }
}

function ScreenSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-2.5">
      <div className="rounded-card bg-surface h-40 animate-pulse" />
      <div className="rounded-card bg-surface h-20 animate-pulse" />
    </div>
  );
}
