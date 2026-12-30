import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/server";

/** Google or Microsoft sends the student back here with a one-time code. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const next = safeNextPath(request.cookies.get("after-sign-in")?.value);
      return NextResponse.redirect(new URL(next, request.url));
    }
  }
  // The usual cause is an account outside the college, which the database refuses.
  return NextResponse.redirect(new URL("/login?error=account", request.url));
}
