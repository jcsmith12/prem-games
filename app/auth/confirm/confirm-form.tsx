"use client";

import { useSearchParams } from "next/navigation";
import { useFormStatus } from "react-dom";
import { confirmSignIn } from "./actions";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-btn bg-accent text-bg disabled:bg-surface-2 disabled:text-muted mt-6 min-h-12 w-full font-bold"
    >
      {pending ? "Signing in…" : "Finish signing in"}
    </button>
  );
}

export function ConfirmForm() {
  const params = useSearchParams();
  const fields = ["token_hash", "type", "code"] as const;
  return (
    <form action={confirmSignIn}>
      {fields.map((f) => {
        const v = params.get(f);
        return v ? <input key={f} type="hidden" name={f} value={v} /> : null;
      })}
      <SubmitButton />
    </form>
  );
}
