import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client for cron jobs and admin actions. It bypasses RLS and the
 * lock triggers, so only call it from server code that has already checked
 * who is asking, and write audit_log for admin changes.
 */
export function createAdminClient() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service role is not configured");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
