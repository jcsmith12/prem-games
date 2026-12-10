"use client";

import { useActionState } from "react";
import { sendMagicLink, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, {
    status: "idle",
  });
  return (
    <form action={action} className="mt-6 flex flex-col gap-3">
      <label
        htmlFor="email"
        className="text-muted text-xs font-semibold tracking-[0.08em] uppercase"
      >
        Work email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        className="rounded-btn border-line bg-surface text-text placeholder:text-faint min-h-12 border px-4 text-base"
        placeholder="you@company.com"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-btn bg-accent text-bg disabled:bg-surface-2 disabled:text-muted min-h-12 font-bold"
      >
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      <p
        role="status"
        aria-live="polite"
        className={state.status === "error" ? "text-sm text-red-300" : "text-muted text-sm"}
      >
        {state.message}
      </p>
    </form>
  );
}
