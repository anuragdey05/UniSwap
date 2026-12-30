import assert from "node:assert/strict";
import { test } from "node:test";
import { safeNextPath } from "../../lib/auth/next-path.ts";

test("sign-in returns only to pages of this app", () => {
  assert.equal(safeNextPath("/listings/1?a=b#c"), "/listings/1?a=b#c");
  for (const bad of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/a\\b", "javascript:alert(1)"]) {
    assert.equal(safeNextPath(bad), "/", String(bad));
  }
});
