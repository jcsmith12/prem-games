import { Suspense } from "react";
import { ConfirmForm } from "./confirm-form";

export const metadata = { title: "Sign in · Prem Games" };

export default function ConfirmPage() {
  return (
    <main className="mx-auto w-full max-w-[480px] px-5 pt-16">
      <div className="font-display text-[34px] font-extrabold tracking-[0.04em] uppercase">
        Prem<span className="text-accent">Games</span>
      </div>
      <p className="text-muted mt-2 text-sm">One tap and you&apos;re in.</p>
      <Suspense fallback={<div className="rounded-btn bg-surface-2 mt-6 h-12" />}>
        <ConfirmForm />
      </Suspense>
    </main>
  );
}
