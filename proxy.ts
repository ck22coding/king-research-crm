import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Auth gate: every route except /login, /auth/callback, /api/test-auth, and
// Next internals requires a signed-in Supabase user. getClaims() (not
// getSession()) because it verifies the JWT signature — getSession() just
// reads the cookie unverified. Unlike getUser(), getClaims() verifies
// locally against the project's cached JWKS (this project uses asymmetric
// ES256 signing keys) instead of round-tripping to the Auth server on every
// request; it still falls back to a network call itself if that ever isn't
// possible, so this is a strict latency win with no verification gap.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();

  if (!data) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!login|auth/callback|api/test-auth|api/runner/pair$|_next/static|_next/image|favicon.ico).*)",
  ],
};
