import { connection } from "next/server";

// Used by deployments and uptime checks. Answers 200 only when Supabase answers too.
export async function GET() {
  await connection();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  let database = false;
  if (url && key) {
    database = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: key },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    }).then((response) => response.ok, () => false);
  }

  return Response.json(
    { status: database ? "ok" : "unavailable" },
    { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
