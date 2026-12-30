import assert from "node:assert/strict";
import { test } from "node:test";
import type * as B from "../../lib/backend/types.ts";
import { toReport } from "../../lib/market/map.ts";

const sign = async (path: string) => path;
const person = (id: string): B.Person => ({ id, displayName: id, avatarPath: null, averageRating: null, ratingCount: 0, completedSales: 0 });
const item = (status: B.ListingStatus): B.ListingSummary => ({ id: "item", title: "Lamp", status, category: null, coverImage: null });
const report = (changes: Partial<B.Report> = {}): B.Report => ({
  id: "r", reason: "scam", details: "Asked for money first", status: "open", reporter: person("sender"),
  listing: null, person: person("reported"), dealId: null, createdAt: "2027-01-01T00:00:00Z", ...changes,
});

test("the decisions fit what was reported", async () => {
  const decisions = async (changes: Partial<B.Report>) => (await toReport(report(changes), "admin", sign)).decisions;
  assert.deepEqual(await decisions({}), ["suspend_person", "dismiss"]);
  assert.deepEqual(await decisions({ listing: item("published") }), ["remove_listing", "suspend_person", "dismiss"]);
  assert.deepEqual(await decisions({ listing: item("reserved") }), ["suspend_person", "dismiss"]);
  assert.deepEqual(await decisions({ listing: item("reserved"), dealId: "d" }), ["complete_deal", "cancel_deal", "suspend_person", "dismiss"]);
  assert.deepEqual(await decisions({ status: "resolved" }), []);
});

test("an admin who is reported can't decide, or see who reported them and why", async () => {
  const seen = await toReport(report(), "reported", sign);
  assert.equal(seen.myPart, "reported");
  assert.deepEqual(seen.decisions, []);
  assert.equal(seen.reporter, null);
  assert.equal(seen.details, null);
  assert.ok(!JSON.stringify(seen).includes("sender"));
});

test("an admin can't decide a report they sent", async () => {
  const seen = await toReport(report(), "sender", sign);
  assert.equal(seen.myPart, "reporter");
  assert.deepEqual(seen.decisions, []);
});
