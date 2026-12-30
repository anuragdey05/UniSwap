import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { deletePhoto } from "@/lib/photos/storage";

const BATCH = 200;
const AT_ONCE = 20;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Daily job: deletes photos that were uploaded but never ended up on a listing. */
export async function GET(request: Request) {
  const { CRON_SECRET, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  if (!CRON_SECRET || !timingSafeEqual(
    digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${CRON_SECRET}`),
  )) return new Response(null, { status: 401 });
  if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    return Response.json({ message: "SUPABASE_SECRET_KEY is not set." }, { status: 500 });
  }

  const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc("list_unused_photos", { p_limit: BATCH });
  if (error) return Response.json({ message: "Could not list unused photos." }, { status: 500 });

  const paths = (data as { storage_path: string }[]).map((row) => row.storage_path);
  const deleted: string[] = [];
  for (let i = 0; i < paths.length; i += AT_ONCE) {
    const group = paths.slice(i, i + AT_ONCE);
    const results = await Promise.allSettled(group.map(deletePhoto));
    deleted.push(...group.filter((_, index) => results[index].status === "fulfilled"));
  }
  if (deleted.length) {
    const marked = await supabase.rpc("mark_photos_deleted", { p_paths: deleted });
    if (marked.error) return Response.json({ message: "Could not record deleted photos." }, { status: 500 });
  }
  const failed = paths.length - deleted.length;
  return Response.json({ deleted: deleted.length, failed }, { status: failed ? 500 : 200 });
}
