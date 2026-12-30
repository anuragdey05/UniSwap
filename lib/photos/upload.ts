import { MAX_PHOTO_BYTES, MAX_PHOTO_EDGE, type PhotoType } from "./rules";

export type UploadedPhoto = { path: string; url: string; width: number; height: number };

const UNREADABLE = "We could not read that photo. Try a JPEG or PNG image.";
const FAILED = "The photo did not upload. Check your connection and try again.";

function encode(canvas: HTMLCanvasElement, type: PhotoType, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Redraws the photo smaller. This also drops its metadata, including the GPS position. */
async function shrink(file: File) {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(UNREADABLE);
  }
  try {
    const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error(UNREADABLE);
    // JPEG has no transparency, so transparent areas would otherwise turn black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.82, 0.65, 0.45]) {
      // A browser that cannot write WebP hands back a PNG instead.
      let blob = await encode(canvas, "image/webp", quality);
      if (blob?.type !== "image/webp") blob = await encode(canvas, "image/jpeg", quality);
      if (blob && blob.size <= MAX_PHOTO_BYTES) {
        return { blob, width: canvas.width, height: canvas.height };
      }
    }
    throw new Error("That photo is too large. Try a smaller one.");
  } finally {
    bitmap.close();
  }
}

export async function uploadPhoto(file: File): Promise<UploadedPhoto> {
  const { blob, width, height } = await shrink(file);

  let reply: Response;
  try {
    reply = await fetch("/api/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: blob.type, bytes: blob.size }),
    });
  } catch {
    throw new Error(FAILED);
  }
  const body = await reply.json().catch(() => null);
  if (!reply.ok || !body?.upload) throw new Error(body?.message ?? FAILED);

  const stored = await fetch(body.upload.url, {
    method: "PUT",
    headers: body.upload.headers,
    body: blob,
  }).catch(() => null);
  if (!stored?.ok) throw new Error(FAILED);

  return { path: body.path, url: body.url, width, height };
}
