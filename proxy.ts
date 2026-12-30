import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/security/csp";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { updateSession } from "@/lib/supabase/proxy";

// Everything else needs a signed-in student. /api/cron checks its own secret, and
// /api/health tells the deployment test only whether the app is up.
const PUBLIC_PATHS = ["/login", "/auth", "/api/cron", "/api/health"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce);
  // Next.js reads the nonce from the request's copy of the policy.
  request.headers.set("Content-Security-Policy", policy);
  request.headers.set("x-nonce", nonce);

  const response = await respond(request);
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

async function respond(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isSupabaseConfigured()) {
    if (isPublic(pathname) || process.env.NODE_ENV === "development") {
      return NextResponse.next({ request });
    }
    return new NextResponse("UniSwap is not set up yet.", { status: 503 });
  }

  const { response, signedIn } = await updateSession(request);
  if (signedIn || isPublic(pathname)) return response;

  if (pathname.startsWith("/api/")) {
    return withSession(NextResponse.json({ error: "unauthenticated" }, { status: 401 }), response);
  }
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return withSession(NextResponse.redirect(login), response);
}

/** Keeps the cookies Supabase set, such as the removal of an expired session. */
function withSession(target: NextResponse, source: NextResponse) {
  source.cookies.getAll().forEach((cookie) => target.cookies.set(cookie));
  return target;
}

export const config = {
  // Skips build output, /images and files at the root such as /icon.svg.
  matcher: [
    "/((?!_next/static|_next/image|images/|[^/]+\\.(?:ico|svg|png|txt|xml|webmanifest)$).*)",
  ],
};
