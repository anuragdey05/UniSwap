import assert from "node:assert/strict";
import { test } from "node:test";
import type { AuctionState } from "../../lib/market/types.ts";
import { applyAuctionUpdate, newerAuction, toOffer } from "../../lib/market/map.ts";

const now = Date.parse("2027-01-01T00:00:00Z");
const state: AuctionState = {
  currentPrice: 100, bidCount: 2, endsAt: "2027-01-01T01:00:00Z", startsAt: "2026-12-31T00:00:00Z",
  startPrice: 50, minimumBid: 110, increment: 10, buyNowPrice: null, reserve: "not_met", ended: false,
  mine: { leading: true, maximum: 200 },
};
const update = {
  currentPrice: 150, minimumNextBid: 160, bidCount: 3, reserveMet: true, buyNowPrice: null,
  endsAt: "2027-01-01T01:02:00Z", isFinalized: false,
};

test("a live bid moves the price, the end time and the reserve", () => {
  const next = applyAuctionUpdate(state, update, now);
  assert.equal(next.currentPrice, 150);
  assert.equal(next.endsAt, update.endsAt);
  assert.equal(next.reserve, "met");
  assert.deepEqual(next.mine, { leading: true, maximum: 200 });
});

test("the lead is lost only when the price passes the student's maximum", () => {
  assert.equal(applyAuctionUpdate(state, { ...update, currentPrice: 200 }, now).mine?.leading, true);
  assert.equal(applyAuctionUpdate(state, { ...update, currentPrice: 201 }, now).mine?.leading, false);
});

test("a late event does not turn the price back", () => {
  assert.equal(applyAuctionUpdate(state, { ...update, bidCount: 1, currentPrice: 60 }, now), state);
});

test("server data from before a live bid does not replace it", () => {
  const live = applyAuctionUpdate(state, update, now);
  assert.equal(newerAuction(live, state), live);
  const fresh = { ...live, mine: { leading: false, maximum: 200 } };
  assert.equal(newerAuction(live, fresh), fresh);
});

test("an offer knows which side made it", async () => {
  const person = (id: string) => ({ id, displayName: id, avatarPath: null, averageRating: null, ratingCount: 0, completedSales: 0 });
  const offer = {
    id: "o", listing: { id: "l", title: "Lamp" }, buyer: person("buyer"), seller: person("seller"), amount: 5,
    status: "pending", needsMyAnswer: false, parentOfferId: null, expiresAt: "", createdAt: "",
  };
  const from = (isMine: boolean, viewer: string) => toOffer({ ...offer, isMine } as never, viewer, async (path) => path).then((o) => o.from);
  assert.equal(await from(true, "buyer"), "buyer");
  assert.equal(await from(false, "buyer"), "seller");
  assert.equal(await from(true, "seller"), "seller");
  assert.equal(await from(false, "seller"), "buyer");
});
