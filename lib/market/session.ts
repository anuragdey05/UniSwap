import "server-only";
import { cache } from "react";
import { createBackend } from "@/lib/backend/api";
import { createClient } from "@/lib/supabase/server";

/** One database client per request, acting as the signed-in student. */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  return {
    userId: claims?.sub ?? null,
    email: typeof claims?.email === "string" ? claims.email : "",
    backend: createBackend(supabase),
  };
});
