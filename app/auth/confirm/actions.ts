"use server";

import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = ["email", "magiclink", "signup", "invite", "recovery"];

/**
 * Finishes sign-in. Runs only when the person taps the button, so email
 * link scanners (e.g. Outlook Safe Links) that open links ahead of the
 * reader can't use up the one-time link.
 */
export async function confirmSignIn(form: FormData) {
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = String(form.get("type") ?? "email") as EmailOtpType;
  const code = String(form.get("code") ?? "");
  const supabase = await createClient();

  let reason = "missing";
  if (tokenHash && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) redirect("/survivor");
    reason = error.code ?? "verify_failed";
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) redirect("/survivor");
    reason = error.code ?? "exchange_failed";
  }
  console.warn("sign-in link failed", reason);
  redirect(`/login?error=link&reason=${encodeURIComponent(reason)}`);
}
