import { TabBar } from "./tab-bar";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[480px] px-5 pb-28">
      <header className="flex items-center justify-between pt-5">
        <div className="font-display text-[22px] font-extrabold tracking-[0.04em] uppercase">
          Prem<span className="text-accent">Games</span>
        </div>
        {/* Avatar initials come from the signed-in player once auth lands (WP2). */}
        <div
          aria-label="Your profile"
          className="bg-surface-2 flex size-9 items-center justify-center rounded-full text-sm font-bold"
        >
          ?
        </div>
      </header>
      <TabBar />
      <main className="mt-5">{children}</main>
    </div>
  );
}
