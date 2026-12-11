"use server";

import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface LoginState {
  status: "idle" | "sent" | "error";
  message?: string;
}

export async function sendMagicLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { status: "error", message: "Enter a valid email address." };
  }
  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const sent: LoginState = { status: "sent", message: `Check ${email} for a sign-in link.` };

  // Only email people on the league list. Same reply either way, so the form
  // can't be used to find out who is on it.
  const { data: player, error: lookupError } = await createAdminClient()
    .from("players")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (lookupError)
    return { status: "error", message: "Couldn't send the link. Try again in a minute." };
  if (!player) return sent;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/confirm`, shouldCreateUser: true },
  });
  if (error) return { status: "error", message: "Couldn't send the link. Try again in a minute." };
  return sent;
}
