import { Suspense } from "react";
import { LinkError } from "./link-error";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Prem Games" };

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-[480px] px-5 pt-16">
      <div className="font-display text-[34px] font-extrabold tracking-[0.04em] uppercase">
        Prem<span className="text-accent">Games</span>
      </div>
      <p className="text-muted mt-2 text-sm">
        Survivor and Points are Bad for the office league. Sign in with the email the league admin
        added for you.
      </p>
      <Suspense fallback={null}>
        <LinkError />
      </Suspense>
      <LoginForm />
    </main>
  );
}
