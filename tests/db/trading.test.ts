import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { code, createDatabase, value } from "./harness.ts";

let db: Awaited<ReturnType<typeof createDatabase>>;
before(async () => { db = await createDatabase(); });
after(() => db?.close());

const kinds = async (person: { listNotifications: Awaited<ReturnType<typeof db.person>>["listNotifications"] }) =>
  value(await person.listNotifications()).items.map((n) => n.kind);
const finalize = () => db.sql("select private.finalize_expired_auctions()");

test("proxy bidding raises the price only as far as needed", async () => {
  const [seller, a, b] = [await db.person(), await db.person(), await db.person()];
  const { id, auction } = await db.auction(seller);
  assert.equal(auction!.minimumNextBid, 100);
  let state = value(await a.placeBid(id, 500));
  assert.deepEqual([state.currentPrice, state.isLeading, state.myMaximum, state.bidCount], [100, true, 500, 1]);
  assert.equal(code(await b.placeBid(id, 109)), "bid_too_low");
  state = value(await b.placeBid(id, 200));
  assert.deepEqual([state.currentPrice, state.isLeading, state.myMaximum], [210, false, 200]);
  state = value(await b.placeBid(id, 505));
  assert.deepEqual([state.currentPrice, state.isLeading], [505, true]);
  assert.deepEqual(await kinds(a), ["outbid"]);
  state = value(await a.placeBid(id, 1000));
  assert.deepEqual([state.currentPrice, state.isLeading], [515, true]);
  state = value(await a.placeBid(id, 2000));
  assert.deepEqual([state.currentPrice, state.myMaximum], [515, 2000]);
  assert.equal(code(await a.placeBid(id, 1500)), "bid_too_low");
  assert.deepEqual(value(await b.listMyBids()).items.map((l) => l.id), [id]);
});

test("a tie goes to the earlier bidder", async () => {
  const [seller, a, b] = [await db.person(), await db.person(), await db.person()];
  const { id } = await db.auction(seller);
  value(await a.placeBid(id, 300));
  const state = value(await b.placeBid(id, 300));
  assert.deepEqual([state.currentPrice, state.isLeading], [300, false]);
});

test("impossible amounts are refused", async () => {
  const [seller, a] = [await db.person(), await db.person()];
  const { id } = await db.auction(seller);
  for (const amount of [NaN, Infinity, -5, 0, 1e12, null as never]) {
    assert.equal(code(await a.placeBid(id, amount)), "invalid_input", String(amount));
  }
  assert.equal(code(await seller.placeBid(id, 500)), "not_allowed");
  assert.equal(code(await a.placeBid((await db.fixedPrice(seller)).id, 5000)), "invalid_input");
});

test("other people never see the reserve or a private maximum", async () => {
  const [seller, a, b] = [await db.person(), await db.person(), await db.person()];
  const { id } = await db.auction(seller, { reservePrice: 777 });
  value(await a.placeBid(id, 666));
  const seen = value(await b.getListing(id));
  assert.equal(seen.auction!.hasReserve, true);
  assert.equal(seen.auction!.reserveMet, false);
  assert.doesNotMatch(JSON.stringify(seen), /777|666/);
  assert.doesNotMatch(JSON.stringify(value(await seller.getListing(id))), /666/);
  const sent = await db.sql("select payload from realtime.messages where topic = $1", [`listing:${id}`]);
  assert.ok(sent.length > 0);
  assert.doesNotMatch(JSON.stringify(sent), /777|666/);
});

test("meeting the reserve moves the price to it", async () => {
  const [seller, a] = [await db.person(), await db.person()];
  const { id } = await db.auction(seller, { reservePrice: 400 });
  assert.equal(value(await a.placeBid(id, 300)).reserveMet, false);
  const state = value(await a.placeBid(id, 450));
  assert.deepEqual([state.currentPrice, state.reserveMet], [400, true]);
});

test("a bid in the last two minutes adds two minutes; a late bid is refused", async () => {
  const [seller, a, b] = [await db.person(), await db.person(), await db.person()];
  const { id } = await db.auction(seller);
  await db.endIn(id, 60);
  const state = value(await a.placeBid(id, 200));
  const seconds = (Date.parse(state.endsAt) - Date.now()) / 1000;
  assert.ok(seconds > 170 && seconds < 181, String(seconds));
  await db.endIn(id, -1);
  assert.equal(code(await b.placeBid(id, 900)), "conflict");
});

test("a bid that waited past the end is refused", async () => {
  const [seller, a] = [await db.person(), await db.person()];
  const { id } = await db.auction(seller);
  await db.endIn(id, 1);
  const lock = db.sql("with l as (select id from public.listings where id = $1 for update) select pg_sleep(1.5) from l", [id]);
  await new Promise((resolve) => setTimeout(resolve, 200));
  const bid = a.placeBid(id, 200);
  await lock;
  assert.equal(code(await bid), "conflict");
});

test("simultaneous bids leave one leader and a consistent price", async () => {
  const seller = await db.person();
  const { id } = await db.auction(seller);
  const bidders = await Promise.all(Array.from({ length: 12 }, () => db.person()));
  const results = await Promise.all(bidders.map((b, i) => b.placeBid(id, 1000 + i * 100)));
  assert.ok(results.every((r) => r.ok || r.error.code === "bid_too_low"), JSON.stringify(results));
  const state = value(await bidders[11].getListing(id)).auction!;
  assert.equal(state.isLeading, true);
  assert.equal(state.bidCount, results.filter((r) => r.ok).length);
  assert.ok(state.currentPrice >= 1100 && state.currentPrice <= 2010, String(state.currentPrice));
});

test("a finished auction becomes one deal, however often it is finalized", async () => {
  const [seller, a, b] = [await db.person(), await db.person(), await db.person()];
  const { id } = await db.auction(seller);
  value(await a.placeBid(id, 300));
  value(await b.placeBid(id, 200));
  await db.endIn(id, -1);
  await Promise.all([finalize(), finalize(), finalize()]);
  const deals = value(await a.listDeals()).items;
  assert.equal(deals.length, 1);
  assert.deepEqual([deals[0].agreedPrice, deals[0].source, deals[0].myRole], [210, "auction", "buyer"]);
  assert.equal(value(await a.getListing(id)).status, "reserved");
  assert.equal(value(await a.getListing(id)).dealId, deals[0].id);
  assert.equal(value(await b.getListing(id)).dealId, null);
  assert.ok((await kinds(a)).includes("auction_won"));
  assert.ok((await kinds(seller)).includes("auction_sold"));
});

test("an auction below its reserve expires unsold", async () => {
  const [seller, a] = [await db.person(), await db.person()];
  const { id } = await db.auction(seller, { reservePrice: 900 });
  value(await a.placeBid(id, 300));
  await db.endIn(id, -1);
  await finalize();
  assert.equal(value(await seller.getListing(id)).status, "expired");
  assert.deepEqual(value(await a.listDeals()).items, []);
  assert.ok((await kinds(seller)).includes("auction_unsold"));
});

test("only one of several simultaneous buyers gets the item", async () => {
  const seller = await db.person();
  const listing = await db.fixedPrice(seller);
  const buyers = await Promise.all(Array.from({ length: 8 }, () => db.person()));
  const results = await Promise.all(buyers.map((b) => b.buyNow(listing.id)));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.ok(results.every((r) => r.ok || r.error.code === "conflict"), JSON.stringify(results));
  assert.equal(code(await seller.buyNow((await db.fixedPrice(seller)).id)), "not_allowed");
});

test("a buyer can hold five open deals, even when buying at the same moment", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const listings = [];
  for (let i = 0; i < 8; i++) listings.push(await db.fixedPrice(seller));
  const results = await Promise.all(listings.map((l) => buyer.buyNow(l.id)));
  assert.equal(results.filter((r) => r.ok).length, 5);
  assert.equal(results.filter((r) => code(r) === "rate_limited").length, 3);

  // Winning an auction still works, and finishing deals frees places.
  const { id } = await db.auction(seller);
  value(await buyer.placeBid(id, 200));
  await db.endIn(id, -1);
  await finalize();
  const deals = value(await buyer.listDeals()).items;
  assert.equal(deals.length, 6);
  const free = listings.find((_, i) => !results[i].ok)!;
  value(await buyer.cancelDeal(deals[0].id, "Too many"));
  assert.equal(code(await buyer.buyNow(free.id)), "rate_limited");
  value(await buyer.cancelDeal(deals[1].id, "Too many"));
  value(await buyer.buyNow(free.id));
});

test("a buyer can use buy-now ten times a day", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  for (let i = 0; i < 10; i++) {
    value(await buyer.cancelDeal(value(await buyer.buyNow(listing.id)).id, "Changed my mind"));
  }
  assert.equal(code(await buyer.buyNow(listing.id)), "rate_limited");
});

test("auction buy-now ends the auction, and is gone after the first bid", async () => {
  const [seller, a, b] = [await db.person(), await db.person(), await db.person()];
  const first = await db.auction(seller, { buyNowPrice: 800 });
  const deal = value(await a.buyNow(first.id));
  assert.deepEqual([deal.agreedPrice, deal.source], [800, "buy_now"]);
  assert.equal(code(await b.placeBid(first.id, 900)), "conflict");
  const second = await db.auction(seller, { buyNowPrice: 800 });
  assert.equal(value(await b.placeBid(second.id, 150)).buyNowPrice, null);
  assert.equal(code(await a.buyNow(second.id)), "conflict");
  assert.equal(code(await a.buyNow((await db.auction(seller)).id)), "conflict");
});

test("offers can be countered back and forth, then accepted", async () => {
  const [seller, buyer, rival] = [await db.person(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  const offer = value(await buyer.makeOffer(listing.id, 600));
  assert.deepEqual([offer.isMine, offer.needsMyAnswer], [true, false]);
  assert.equal(code(await buyer.makeOffer(listing.id, 650)), "conflict");
  const rivalOffer = value(await rival.makeOffer(listing.id, 500));
  assert.equal(code(await buyer.answerOffer(offer.id, { action: "accept" })), "not_allowed");
  assert.equal(code(await rival.answerOffer(offer.id, { action: "accept" })), "not_found");
  const counter = value(await seller.answerOffer(offer.id, { action: "counter", amount: 800 }));
  assert.deepEqual([counter.amount, counter.parentOfferId, counter.isMine], [800, offer.id, true]);
  assert.equal(code(await seller.answerOffer(offer.id, { action: "accept" })), "conflict");
  const back = value(await buyer.answerOffer(counter.id, { action: "counter", amount: 700 }));
  const accepted = value(await seller.answerOffer(back.id, { action: "accept" }));
  assert.equal(accepted.status, "accepted");
  const [deal] = value(await buyer.listDeals()).items;
  assert.deepEqual([deal.agreedPrice, deal.source], [700, "offer"]);
  assert.equal(value(await rival.listOffers("buyer")).items[0].status, "declined");
  assert.equal(value(await seller.listOffers("seller", { listingId: listing.id })).items.length, 4);
  assert.equal(code(await rival.withdrawOffer(rivalOffer.id)), "conflict");
});

test("offers have limits", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  assert.equal(code(await buyer.makeOffer(listing.id, 1001)), "invalid_input");
  assert.equal(code(await seller.makeOffer(listing.id, 100)), "not_allowed");
  assert.equal(code(await buyer.makeOffer((await db.fixedPrice(seller, { acceptsOffers: false })).id, 10)), "conflict");
  const offer = value(await buyer.makeOffer(listing.id, 100));
  assert.equal(value(await buyer.withdrawOffer(offer.id)).status, "withdrawn");
  const second = value(await buyer.makeOffer(listing.id, 200));
  await db.sql("update public.offers set expires_at = now() - interval '1 minute' where id = $1", [second.id]);
  assert.equal(value(await buyer.listOffers("buyer")).items[0].status, "expired");
  assert.equal(code(await seller.answerOffer(second.id, { action: "accept" })), "conflict");
  value(await buyer.makeOffer(listing.id, 300));
});

test("a deal completes when both confirm, then each side reviews once", async () => {
  const [seller, buyer, stranger] = [await db.person(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  const deal = value(await buyer.buyNow(listing.id));
  assert.equal(code(await stranger.confirmHandoff(deal.id)), "not_found");
  assert.equal(code(await buyer.submitReview(deal.id, 5)), "conflict");
  const half = value(await seller.confirmHandoff(deal.id));
  assert.deepEqual([half.status, half.iConfirmed, half.theyConfirmed], ["pending_handoff", true, false]);
  assert.equal(value(await seller.confirmHandoff(deal.id)).status, "pending_handoff");
  assert.equal(value(await buyer.getDeal(deal.id)).canCancel, false);
  assert.equal(code(await buyer.cancelDeal(deal.id, "Changed my mind")), "conflict");
  const done = value(await buyer.confirmHandoff(deal.id));
  assert.deepEqual([done.status, done.canReview, done.iReviewed], ["completed", true, false]);
  assert.equal(value(await buyer.getListing(listing.id)).status, "sold");
  value(await buyer.submitReview(deal.id, 4, "Smooth"));
  assert.equal(code(await buyer.submitReview(deal.id, 1)), "conflict");
  assert.equal(code(await seller.submitReview(deal.id, 6)), "invalid_input");
  const profile = value(await stranger.getProfile(seller.id));
  assert.deepEqual([profile.averageRating, profile.ratingCount, profile.completedSales], [4, 1, 1]);
  assert.equal(value(await stranger.listReviews(seller.id)).items[0].comment, "Smooth");
  assert.equal(value(await buyer.getDeal(deal.id)).iReviewed, true);
});

test("cancelling a deal puts the item back on sale, and it can sell again", async () => {
  const [seller, a, b] = [await db.person(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  const deal = value(await a.buyNow(listing.id));
  assert.equal(code(await a.cancelDeal(deal.id, "")), "invalid_input");
  assert.equal(value(await a.cancelDeal(deal.id, "Can't make it")).status, "cancelled");
  assert.equal(value(await b.getListing(listing.id)).status, "published");
  value(await b.buyNow(listing.id));
});

test("another college can't bid, buy, offer, save, chat or report", async () => {
  const [seller, outsider] = [await db.person(), await db.person("Out", "other.edu")];
  const [item, auction] = [await db.fixedPrice(seller), await db.auction(seller)];
  for (const attempt of [
    outsider.placeBid(auction.id, 500), outsider.buyNow(item.id), outsider.makeOffer(item.id, 10),
    outsider.setFavorite(item.id, true), outsider.startConversation(item.id),
    outsider.submitReport({ listingId: item.id }, "scam"), outsider.setBlocked(seller.id, true),
    outsider.listPersonListings(seller.id), outsider.listReviews(seller.id),
  ]) assert.equal(code(await attempt), "not_found");
  assert.deepEqual(value(await outsider.searchListings()).items, []);
});

test("offers and counter-offers refuse NaN", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  assert.equal(code(await buyer.makeOffer(listing.id, NaN)), "invalid_input");
  const offer = value(await buyer.makeOffer(listing.id, 10));
  assert.equal(code(await seller.answerOffer(offer.id, { action: "counter", amount: NaN })), "invalid_input");
});

test("every function open to clients checks for an active member first", async () => {
  const unchecked = await db.sql(`
    select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
      and has_function_privilege('authenticated', p.oid, 'execute')
      and p.prosrc !~ 'private.require_(member|admin)\\(\\)'`);
  assert.deepEqual(unchecked, []);
});

test("clients cannot reach the tables behind the functions", async () => {
  const me = await db.person();
  for (const table of [
    "conversations", "messages", "notifications", "reviews", "reports", "user_blocks", "photo_uploads", "bids",
  ]) {
    await assert.rejects(db.sqlAs(me.id, `select * from public.${table}`), /permission denied/, table);
  }
  const open = await db.sql(`
    select p.oid::regprocedure::text as name from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
      and has_function_privilege('anon', p.oid, 'execute')`);
  assert.deepEqual(open, []);
  const helpers = await db.sql(`
    select p.proname as name from pg_proc p
    where p.pronamespace = 'private'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
      and p.proname in ('open_deal', 'take_down', 'suspend_person', 'notify', 'complete_deal', 'void_deal', 'finalize_expired_auctions')`);
  assert.deepEqual(helpers, []);
});
