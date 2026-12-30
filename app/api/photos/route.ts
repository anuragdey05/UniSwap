import { getSession } from "@/lib/market/session";
import { isPhotoSize, isPhotoType } from "@/lib/photos/rules";
import { signUpload, signView } from "@/lib/photos/storage";

const reply = (message: string, status: number) => Response.json({ message }, { status });

/** Hands the signed-in student a link that accepts one photo. */
export async function POST(request: Request) {
  // Other sites cannot send this content type here without permission.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply("Unsupported request.", 415);
  const input = await request.json().catch(() => null);
  if (!isPhotoType(input?.type) || !isPhotoSize(input?.bytes)) {
    return reply("Use a JPEG or WebP photo of at most 2 MB.", 400);
  }

  const { userId, backend } = await getSession();
  if (!userId) return reply("Please sign in again.", 401);

  const reserved = await backend.reservePhotoUpload(input.type, input.bytes);
  if (!reserved.ok) {
    const { code, message } = reserved.error;
    const status = code === "not_signed_in" ? 401 : code === "rate_limited" ? 429 : code === "unavailable" ? 503 : 400;
    return reply(message, status);
  }

  const path = reserved.data.storagePath;
  return Response.json({
    path,
    upload: await signUpload(path, input.type, input.bytes),
    url: await signView(path),
  }, { headers: { "Cache-Control": "no-store" } });
}
