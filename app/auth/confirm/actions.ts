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
/** Link the player row now, so the first screen's data can load in parallel. */
async function signedIn(supabase: Awaited<ReturnType<typeof createClient>>): Promise<never> {
  await supabase.rpc("claim_player");
  redirect("/survivor");
}

export async function confirmSignIn(form: FormData) {
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = String(form.get("type") ?? "email") as EmailOtpType;
  const code = String(form.get("code") ?? "");
  const supabase = await createClient();

  let reason = "missing";
  if (tokenHash && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return signedIn(supabase);
    reason = error.code ?? "verify_failed";
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return signedIn(supabase);
    reason = error.code ?? "exchange_failed";
  }
  console.warn("sign-in link failed", reason);
  redirect(`/login?error=link&reason=${encodeURIComponent(reason)}`);
}
