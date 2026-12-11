/**
 * Supabase settings. Accepts both the new key names that the Vercel
 * Marketplace integration syncs (publishable / secret) and the older
 * anon / service_role names.
 */
export function supabaseUrl(): string | undefined {
  return process.env.NEXT_PUBLIC_SUPABASE_URL;
}

/** Public key, safe in the browser; RLS applies. */
export function supabasePublicKey(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/** Server-only key that bypasses RLS. Never expose it to the browser. */
export function supabaseSecretKey(): string | undefined {
  return process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
}

/**
 * True when Supabase env vars are set. Without them the app runs in a
 * read-only demo mode on sample data (local dev and CI smoke tests only).
 */
export function supabaseConfigured(): boolean {
  return Boolean(supabaseUrl() && supabasePublicKey());
}
