import assert from "node:assert/strict";
import { test } from "node:test";
import { signUpload, signView } from "../../lib/photos/storage.ts";

process.env.R2_ENDPOINT = "https://account.r2.cloudflarestorage.com";
process.env.R2_BUCKET = "photos";
process.env.R2_ACCESS_KEY_ID = "id";
process.env.R2_SECRET_ACCESS_KEY = "secret";

test("an upload link fixes the type and size and lasts five minutes", async () => {
  const { url, headers } = await signUpload("a/b/c.webp", "image/webp", 123);
  const { searchParams, pathname } = new URL(url);
  assert.equal(pathname, "/photos/a/b/c.webp");
  assert.equal(searchParams.get("X-Amz-SignedHeaders"), "cache-control;content-length;content-type;host");
  assert.equal(searchParams.get("X-Amz-Expires"), "300");
  assert.equal(headers["Content-Type"], "image/webp");
});

test("a view link repeats within the hour, and always has an hour left", async () => {
  const start = Date.parse("2027-01-01T10:00:00Z");
  const first = await signView("a/b/c.webp", start);
  assert.equal(first, await signView("a/b/c.webp", start + 59 * 60_000));
  assert.notEqual(first, await signView("a/b/c.webp", start + 60 * 60_000));
  assert.equal(new URL(first).searchParams.get("X-Amz-Expires"), "7200");
});
