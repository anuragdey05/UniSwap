import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { code, createDatabase, value } from "./harness.ts";

let db: Awaited<ReturnType<typeof createDatabase>>;
before(async () => { db = await createDatabase(); });
after(() => db?.close());

async function admin() {
  const person = await db.person("Admin");
  await db.sql("update public.profiles set role = 'admin' where user_id = $1", [person.id]);
  return person;
}

test("a buyer and seller share one conversation with unread counts", async () => {
  const [seller, buyer] = [await db.person("Seller"), await db.person("Buyer")];
  const listing = await db.fixedPrice(seller);
  const chat = value(await buyer.startConversation(listing.id));
  assert.equal(value(await buyer.startConversation(listing.id)).id, chat.id);
  assert.deepEqual(value(await seller.listConversations()).items, []);
  value(await buyer.sendMessage(chat.id, "  Is it available?  "));
  value(await buyer.sendMessage(chat.id, "I can come today."));
  assert.equal(value(await seller.getMe()).unreadConversations, 1);
  const [inbox] = value(await seller.listConversations()).items;
  assert.deepEqual([inbox.unreadCount, inbox.otherPerson.displayName, inbox.lastMessage?.body, inbox.lastMessage?.isMine],
    [2, "Buyer", "I can come today.", false]);
  value(await seller.markConversationRead(chat.id));
  assert.equal(value(await seller.getMe()).unreadConversations, 0);
  assert.ok(value(await buyer.getConversation(chat.id)).otherReadAt);
  value(await seller.sendMessage(chat.id, "Yes"));
  const first = value(await buyer.listMessages(chat.id, { limit: 2 }));
  assert.deepEqual(first.items.map((m) => m.body), ["Yes", "I can come today."]);
  const rest = value(await buyer.listMessages(chat.id, { limit: 2, cursor: first.nextCursor }));
  assert.deepEqual(rest.items.map((m) => m.body), ["Is it available?"]);
  assert.equal(rest.nextCursor, null);
  assert.equal(code(await buyer.sendMessage(chat.id, "   ")), "invalid_input");
  assert.equal(code(await buyer.sendMessage(chat.id, "x".repeat(2001))), "invalid_input");
});

test("nobody else can read or join a conversation", async () => {
  const [seller, buyer, stranger] = [await db.person(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  const chat = value(await buyer.startConversation(listing.id));
  assert.equal(code(await stranger.listMessages(chat.id)), "not_found");
  assert.equal(code(await stranger.sendMessage(chat.id, "hi")), "not_found");
  assert.equal(code(await stranger.markConversationRead(chat.id)), "not_found");
  assert.equal(code(await seller.startConversation(listing.id)), "invalid_input");
});

test("a seller can open a chat only with someone who showed interest", async () => {
  const [seller, buyer, stranger] = [await db.person(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  value(await buyer.makeOffer(listing.id, 100));
  assert.equal(value(await seller.startConversation(listing.id, buyer.id)).otherPerson.id, buyer.id);
  assert.equal(code(await seller.startConversation(listing.id, stranger.id)), "not_allowed");
  assert.equal(code(await stranger.startConversation(listing.id, buyer.id)), "not_allowed");
});

test("blocking stops messages, offers and bids both ways, and hides listings", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller, { title: "Quokka plush toy" });
  const auction = await db.auction(seller);
  const chat = value(await buyer.startConversation(listing.id));
  value(await seller.setBlocked(buyer.id, true));
  assert.equal(code(await buyer.sendMessage(chat.id, "hello")), "blocked");
  assert.equal(code(await seller.sendMessage(chat.id, "hello")), "blocked");
  assert.equal(value(await buyer.getConversation(chat.id)).canSend, false);
  assert.equal(code(await buyer.makeOffer(listing.id, 100)), "blocked");
  assert.equal(code(await buyer.buyNow(listing.id)), "blocked");
  assert.equal(code(await buyer.placeBid(auction.id, 200)), "blocked");
  assert.deepEqual(value(await buyer.searchListings({ text: "quokka" })).items, []);
  assert.deepEqual(value(await seller.listBlocked()).map((p) => p.id), [buyer.id]);
  value(await seller.setBlocked(buyer.id, false));
  value(await buyer.makeOffer(listing.id, 100));
  assert.equal(code(await seller.setBlocked(seller.id, true)), "invalid_input");
});

test("live channels admit only the people they are for", async () => {
  const [seller, buyer, stranger] = [await db.person(), await db.person(), await db.person()];
  const outsider = await db.person("Out", "other.edu");
  const listing = await db.fixedPrice(seller);
  const draft = value(await seller.createListing({ ...db.basics, format: "fixed_price", price: 10 }));
  const chat = value(await buyer.startConversation(listing.id));
  const message = value(await buyer.sendMessage(chat.id, "Hello"));
  const reads = async (person: { id: string }, topic: string) =>
    (await db.sqlAs(person.id, "select event, payload from realtime.messages where topic = $1", [topic], topic));

  const [event] = await reads(seller, `conversation:${chat.id}`);
  assert.deepEqual(event, { event: "message_created", payload: message });
  assert.deepEqual(await reads(stranger, `conversation:${chat.id}`), []);
  assert.deepEqual((await reads(seller, `user:${seller.id}`))[0], {
    event: "message_received", payload: { conversationId: chat.id },
  });
  assert.deepEqual(await reads(stranger, `user:${seller.id}`), []);
  assert.ok((await reads(stranger, `listing:${listing.id}`)).length > 0);
  assert.deepEqual(await reads(outsider, `listing:${listing.id}`), []);
  assert.deepEqual(await reads(stranger, `listing:${draft.id}`), []);
  assert.deepEqual(await reads(stranger, "listing:not-an-id"), []);
  await assert.rejects(
    db.sqlAs(seller.id, "insert into realtime.messages (topic, event) values ($1, 'fake')", [`user:${seller.id}`], `user:${seller.id}`),
    /row-level security/,
  );
});

test("notifications can be read one by one or all at once", async () => {
  const [seller, a, b] = [await db.person(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  value(await a.makeOffer(listing.id, 100));
  value(await b.makeOffer(listing.id, 200));
  const [latest] = value(await seller.listNotifications()).items;
  assert.deepEqual([latest.kind, latest.amount, latest.listing?.id, latest.isRead], ["offer_received", 200, listing.id, false]);
  value(await a.markNotificationsRead([latest.id]));
  assert.equal(value(await seller.getMe()).unreadNotifications, 2);
  value(await seller.markNotificationsRead([latest.id]));
  assert.equal(value(await seller.getMe()).unreadNotifications, 1);
  value(await seller.markNotificationsRead());
  assert.equal(value(await seller.getMe()).unreadNotifications, 0);
});

test("an admin resolves reports; students cannot", async () => {
  const [boss, seller, reporter] = [await admin(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  value(await reporter.submitReport({ listingId: listing.id }, "prohibited_item", "Not allowed here"));
  assert.equal(code(await reporter.submitReport({ listingId: listing.id }, "scam")), "conflict");
  assert.equal(code(await reporter.submitReport({} as never, "scam")), "invalid_input");
  assert.equal(code(await reporter.submitReport({ userId: reporter.id }, "scam")), "invalid_input");
  assert.equal(code(await reporter.listReports()), "not_allowed");
  const [report] = value(await boss.listReports()).items;
  assert.equal(report.listing?.id, listing.id);
  assert.equal(code(await reporter.resolveReport(report.id, "dismiss")), "not_allowed");
  assert.equal(value(await boss.resolveReport(report.id, "remove_listing")).status, "resolved");
  assert.equal(code(await reporter.getListing(listing.id)), "not_found");
  assert.equal(value(await seller.listNotifications()).items[0].kind, "listing_removed");
  assert.equal(code(await boss.resolveReport(report.id, "dismiss")), "conflict");
});

test("suspending someone takes their listings down and locks them out", async () => {
  const [boss, seller, reporter] = [await admin(), await db.person(), await db.person()];
  const listing = await db.auction(seller);
  value(await reporter.placeBid(listing.id, 200));
  value(await reporter.submitReport({ userId: seller.id }, "harassment"));
  const report = value(await boss.listReports()).items.find((r) => r.person?.id === seller.id)!;
  value(await boss.resolveReport(report.id, "suspend_person"));
  assert.equal(code(await seller.getMe()), "not_signed_in");
  assert.equal(code(await reporter.getListing(listing.id)), "not_found");
  await db.endIn(listing.id, -1);
  await db.sql("select private.finalize_expired_auctions()");
  assert.deepEqual(value(await reporter.listDeals()).items, []);
});

test("an admin can't decide a report about themselves, about another admin, or from another campus", async () => {
  const [boss, second, reporter] = [await admin(), await admin(), await db.person()];
  value(await reporter.submitReport({ userId: boss.id }, "harassment"));
  const report = value(await second.listReports()).items.find((r) => r.person?.id === boss.id)!;
  assert.equal(code(await boss.resolveReport(report.id, "dismiss")), "not_allowed");
  assert.equal(code(await second.resolveReport(report.id, "suspend_person")), "not_allowed");
  const outside = await db.person("Out", "other.edu");
  await db.sql("update public.profiles set role = 'admin' where user_id = $1", [outside.id]);
  assert.equal(code(await outside.resolveReport(report.id, "dismiss")), "not_found");
});

test("an admin can't decide a report they filed or a deal they are part of", async () => {
  const [boss, second, seller] = [await admin(), await admin(), await db.person()];
  const mine = value(await boss.buyNow((await db.fixedPrice(seller)).id));
  value(await boss.submitReport({ dealId: mine.id }, "no_show"));
  const filed = value(await second.listReports()).items.find((r) => r.dealId === mine.id)!;
  assert.equal(code(await boss.resolveReport(filed.id, "complete_deal")), "not_allowed");
  value(await second.resolveReport(filed.id, "cancel_deal"));

  const other = value(await boss.buyNow((await db.fixedPrice(seller)).id));
  value(await seller.submitReport({ dealId: other.id }, "no_show"));
  const against = value(await second.listReports()).items.find((r) => r.dealId === other.id)!;
  assert.equal(code(await boss.resolveReport(against.id, "dismiss")), "not_allowed");
});

test("an admin can't learn who reported them", async () => {
  const [boss, second, reporter] = [await admin(), await admin(), await db.person()];
  value(await reporter.submitReport({ userId: boss.id }, "harassment", "Told me to pay extra"));
  const seenBy = async (viewer: typeof boss, status: "open" | "dismissed") =>
    value(await viewer.listReports({ status })).items.find((r) => r.person?.id === boss.id)!;
  let own = await seenBy(boss, "open");
  assert.deepEqual([own.reporter, own.details, own.reason], [null, null, "harassment"]);
  const full = await seenBy(second, "open");
  assert.deepEqual([full.reporter?.id, full.details], [reporter.id, "Told me to pay extra"]);
  value(await second.resolveReport(full.id, "dismiss"));
  own = await seenBy(boss, "dismissed");
  assert.deepEqual([own.reporter, own.details], [null, null]);
});

test("suspending someone cancels their open deals, except where the item may have changed hands", async () => {
  const [boss, crook, a, b, c, d] = [
    await admin(), await db.person(), await db.person(), await db.person(), await db.person(), await db.person(),
  ];
  const sell = async (seller: typeof crook, buyer: typeof crook) => {
    const listing = await db.fixedPrice(seller);
    return { listing, deal: value(await buyer.buyNow(listing.id)) };
  };
  const reported = await sell(crook, a);
  const waiting = await sell(b, crook);
  const handedOver = await sell(crook, c);
  const disputed = await sell(crook, d);
  value(await crook.confirmHandoff(reported.deal.id));
  value(await a.submitReport({ dealId: reported.deal.id }, "scam"));
  value(await c.confirmHandoff(handedOver.deal.id));
  value(await d.submitReport({ dealId: disputed.deal.id }, "no_show"));

  const report = value(await boss.listReports()).items.find((r) => r.dealId === reported.deal.id)!;
  value(await boss.resolveReport(report.id, "suspend_person"));

  // The reported deal goes even though one side had confirmed.
  assert.equal(value(await a.getDeal(reported.deal.id)).status, "cancelled");
  assert.equal(value(await b.getDeal(waiting.deal.id)).status, "cancelled");
  assert.equal(value(await d.getDeal(disputed.deal.id)).status, "cancelled");
  assert.equal(value(await c.getDeal(handedOver.deal.id)).status, "pending_handoff");
  // The honest seller's item is for sale again; the suspended seller's is not.
  assert.equal(value(await b.getListing(waiting.listing.id)).status, "published");
  assert.equal(code(await a.getListing(reported.listing.id)), "not_found");
  const open = value(await boss.listReports()).items.map((r) => r.dealId);
  assert.ok(!open.includes(disputed.deal.id) && !open.includes(reported.deal.id));
});

test("suspending over a finished deal leaves it finished", async () => {
  const [boss, seller, buyer] = [await admin(), await db.person(), await db.person()];
  const deal = value(await buyer.buyNow((await db.fixedPrice(seller)).id));
  value(await seller.confirmHandoff(deal.id));
  value(await buyer.confirmHandoff(deal.id));
  value(await buyer.submitReport({ dealId: deal.id }, "misleading"));
  const report = value(await boss.listReports()).items.find((r) => r.dealId === deal.id)!;
  value(await boss.resolveReport(report.id, "suspend_person"));
  assert.equal(value(await buyer.getDeal(deal.id)).status, "completed");
});

test("a suspended seller's item does not go back on sale", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  const deal = value(await buyer.buyNow(listing.id));
  // Suspended from the dashboard, which leaves the deal open.
  await db.sql("update public.profiles set status = 'suspended' where user_id = $1", [seller.id]);
  value(await buyer.cancelDeal(deal.id, "Seller was suspended"));
  assert.deepEqual(await db.sql("select status from public.listings where id = $1", [listing.id]), [{ status: "removed" }]);
});

test("a suspended buyer's offers are closed and can't be accepted", async () => {
  const [boss, seller, buyer] = [await admin(), await db.person(), await db.person()];
  const [first, second] = [await db.fixedPrice(seller), await db.fixedPrice(seller)];
  const offer = value(await buyer.makeOffer(first.id, 100));
  value(await seller.submitReport({ userId: buyer.id }, "scam"));
  const report = value(await boss.listReports()).items.find((r) => r.person?.id === buyer.id)!;
  value(await boss.resolveReport(report.id, "suspend_person"));
  assert.equal(value(await seller.listOffers("seller")).items[0].status, "withdrawn");
  assert.equal(code(await seller.answerOffer(offer.id, { action: "accept" })), "conflict");

  // Suspended some other way, such as in the dashboard, with the offer still open.
  const late = await db.person();
  const open = value(await late.makeOffer(second.id, 100));
  await db.sql("update public.profiles set status = 'suspended' where user_id = $1", [late.id]);
  assert.equal(code(await seller.answerOffer(open.id, { action: "accept" })), "conflict");
  assert.equal(code(await seller.answerOffer(open.id, { action: "counter", amount: 200 })), "conflict");
  value(await seller.answerOffer(open.id, { action: "decline" }));
});

test("a student can send 30 messages a minute and 500 a day", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const chat = value(await buyer.startConversation((await db.fixedPrice(seller)).id));
  value(await buyer.sendMessage(chat.id, "First"));
  // Stand in for earlier messages without sending them.
  await db.sql("update private.rate_limits set hits = 30 where user_id = $1 and action = 'send_message'", [buyer.id]);
  assert.equal(code(await buyer.sendMessage(chat.id, "Too fast")), "rate_limited");
  await db.sql(
    `update private.rate_limits set hits = case action when 'send_message' then 1 else 500 end
     where user_id = $1 and action like 'send_message%'`, [buyer.id]);
  assert.equal(code(await buyer.sendMessage(chat.id, "Too many")), "rate_limited");
});

test("someone suspended while leading an auction does not win it", async () => {
  const [seller, bidder] = [await db.person(), await db.person()];
  const { id } = await db.auction(seller);
  value(await bidder.placeBid(id, 200));
  await db.sql("update public.profiles set status = 'suspended' where user_id = $1", [bidder.id]);
  await db.endIn(id, -1);
  await db.sql("select private.finalize_expired_auctions()");
  assert.equal(value(await seller.getListing(id)).status, "expired");
});

test("a reported deal is frozen until an admin decides", async () => {
  const [boss, seller, buyer] = [await admin(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  const deal = value(await buyer.buyNow(listing.id));
  value(await seller.confirmHandoff(deal.id));
  value(await buyer.submitReport({ dealId: deal.id }, "no_show"));
  assert.equal(value(await seller.getDeal(deal.id)).status, "disputed");
  assert.equal(code(await buyer.confirmHandoff(deal.id)), "conflict");
  const report = value(await boss.listReports()).items.find((r) => r.dealId === deal.id)!;
  assert.equal(report.person?.id, seller.id);
  value(await boss.resolveReport(report.id, "cancel_deal"));
  assert.equal(value(await buyer.getDeal(deal.id)).status, "cancelled");
  assert.equal(value(await buyer.getListing(listing.id)).status, "published");
  assert.equal(value(await buyer.buyNow(listing.id)).iConfirmed, false);
});

test("housekeeping expires offers and clears old notifications", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  const offer = value(await buyer.makeOffer(listing.id, 100));
  await db.sql("update public.offers set expires_at = now() - interval '1 minute' where id = $1", [offer.id]);
  await db.sql("update public.notifications set created_at = now() - interval '91 days' where user_id = $1", [seller.id]);
  await db.sql("select private.run_housekeeping()");
  assert.deepEqual(await db.sql("select status from public.offers where id = $1", [offer.id]), [{ status: "expired" }]);
  assert.deepEqual(value(await seller.listNotifications()).items, []);
  const jobs = (await db.sql("select jobname from cron.job")).map((job) => job.jobname);
  assert.ok(jobs.includes("finalize-expired-auctions") && jobs.includes("marketplace-housekeeping"));
});
