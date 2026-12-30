"use client";

import type { Photo } from "./types";

/**
 * Uploads one photo. Throws an Error whose message can be shown to the student.
 * The stub keeps the photo in this browser tab only.
 */
export async function uploadPhoto(file: File): Promise<Omit<Photo, "alt">> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name} isn't a photo we can read. Use a JPG, PNG or WebP file.`);
  });
  const { width, height } = bitmap;
  bitmap.close();
  return { path: `sample/${crypto.randomUUID()}`, url: URL.createObjectURL(file), width, height };
}
