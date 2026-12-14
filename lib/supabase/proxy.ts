import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfigured, supabasePublicKey, supabaseUrl } from "./env";

// /api/cron authenticates itself with a bearer secret.
const PUBLIC_PATHS = ["/login", "/auth", "/api/cron", "/manifest.webmanifest", "/sw.js"];

/**
 * Refreshes the Supabase session cookie on each request and sends signed-out
 * visitors to /login. This is an optimistic check only: pages and the
 * database enforce access themselves.
 */
export async function updateSession(request: NextRequest) {
  // Supabase sends people back to the Site URL (e.g. "/?code=…") when the
  // redirect isn't allow-listed or the template links there; finish sign-in.
  const params = request.nextUrl.searchParams;
  if (
    !request.nextUrl.pathname.startsWith("/auth") &&
    (params.has("code") || params.has("token_hash"))
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/confirm";
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });
  if (!supabaseConfigured()) return response;

  const supabase = createServerClient(supabaseUrl()!, supabasePublicKey()!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Don't put code between createServerClient and getClaims: it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const isPublic = PUBLIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p));

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}
