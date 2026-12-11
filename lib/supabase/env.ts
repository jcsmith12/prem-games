/**
 * True when Supabase env vars are set. Without them the app runs in a
 * read-only demo mode on sample data (local dev and CI smoke tests only).
 */
export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
