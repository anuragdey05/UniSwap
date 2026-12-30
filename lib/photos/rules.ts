// Shared by the browser and the server. The database enforces the same rules.
export const PHOTO_TYPES = ["image/webp", "image/jpeg"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_PHOTO_EDGE = 1600;

export function isPhotoType(value: unknown): value is PhotoType {
  return PHOTO_TYPES.includes(value as PhotoType);
}

export function isPhotoSize(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_PHOTO_BYTES;
}
