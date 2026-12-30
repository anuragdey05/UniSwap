import { AwsV4Signer } from "aws4fetch";
import type { PhotoType } from "./rules";

const UPLOAD_SECONDS = 5 * 60;
const HOUR_MS = 60 * 60 * 1000;
const VIEW_SECONDS = 2 * 60 * 60;
// Object keys are random and never reused, so a browser may keep its copy.
const CACHE_CONTROL = "private, max-age=604800, immutable";

function settings() {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_ENDPOINT || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error("Photo storage is not configured. Set the R2_* environment variables.");
  }
  return {
    base: `${R2_ENDPOINT.replace(/\/+$/, "")}/${R2_BUCKET}`,
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  };
}

async function presign(
  method: "GET" | "PUT" | "DELETE",
  key: string,
  seconds: number,
  at: Date,
  headers: Record<string, string> = {},
) {
  const { base, ...credentials } = settings();
  const url = new URL(`${base}/${key.split("/").map(encodeURIComponent).join("/")}`);
  url.searchParams.set("X-Amz-Expires", String(seconds));
  const signed = await new AwsV4Signer({
    ...credentials,
    method,
    url: url.toString(),
    headers,
    service: "s3",
    region: "auto",
    datetime: at.toISOString().replace(/[:-]|\.\d{3}/g, ""),
    signQuery: true,
    // Without this, aws4fetch leaves Content-Type and Content-Length unsigned.
    allHeaders: true,
  }).sign();
  return signed.url.toString();
}

/** A link that accepts one photo of exactly this type and size, for five minutes. */
export async function signUpload(key: string, type: PhotoType, bytes: number) {
  const headers = { "Content-Type": type, "Cache-Control": CACHE_CONTROL };
  const url = await presign("PUT", key, UPLOAD_SECONDS, new Date(), {
    ...headers,
    "Content-Length": String(bytes),
  });
  // Browsers set Content-Length themselves and refuse to let a page set it.
  return { url, headers };
}

/**
 * A short-lived link to view a photo. Only sign keys that came from a query the
 * viewer was allowed to run, because the link itself carries the permission.
 * Links are signed on the hour so that they repeat and the browser can cache them.
 */
export function signView(key: string, now = Date.now()) {
  return presign("GET", key, VIEW_SECONDS, new Date(Math.floor(now / HOUR_MS) * HOUR_MS));
}

export async function deletePhoto(key: string) {
  const response = await fetch(await presign("DELETE", key, 60, new Date()), { method: "DELETE" });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Photo storage refused a delete with status ${response.status}`);
  }
}
