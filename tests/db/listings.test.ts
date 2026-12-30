import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { ListingCard, Page } from "../../lib/backend/types.ts";
import { code, createDatabase, value } from "./harness.ts";

let db: Awaited<ReturnType<typeof createDatabase>>;
before(async () => { db = await createDatabase(); });
after(() => db?.close());

const photo = (storagePath: string) => ({ storagePath, altText: "A calculator", width: 800, height: 600 });

test("a draft is visible to its seller only, and to the campus once published", async () => {
  const [seller, buyer, outsider] = [await db.person("Asha"), await db.person(), await db.person("Out", "other.edu")];
  const draft = value(await seller.createListing({ ...db.basics, format: "fixed_price", price: 650 }));
  assert.equal(draft.status, "draft");
  assert.equal(code(await buyer.getListing(draft.id)), "not_found");
  value(await seller.publishListing(draft.id));
  const seen = value(await buyer.getListing(draft.id));
  assert.equal(seen.price, 650);
  assert.equal(seen.seller.displayName, "Asha");
  assert.equal(seen.category?.slug, "electronics");
  assert.equal(seen.isMine, false);
  assert.equal(seen.dealId, null);
  assert.ok(seen.sellerJoinedAt);
  assert.equal(code(await outsider.getListing(draft.id)), "not_found");
});

test("signed-out and suspended people can do nothing", async () => {
  const seller = await db.person();
  const listing = await db.auction(seller);
  assert.equal(code(await db.backendFor(null).getListing(listing.id)), "not_signed_in");
  const suspended = await db.person();
  await db.sql("update public.profiles set status = 'suspended' where user_id = $1", [suspended.id]);
  assert.equal(code(await suspended.placeBid(listing.id, 500)), "not_signed_in");
  assert.equal(code(await suspended.searchListings()), "not_signed_in");
});

test("rejects bad listing details with a reason", async () => {
  const seller = await db.person();
  const make = (extra: object) => seller.createListing({ ...db.basics, format: "fixed_price", price: 10, ...extra } as never);
  for (const extra of [
    { title: "ab" }, { description: "short" }, { price: 0 }, { price: -5 }, { price: "NaN" }, { price: "Infinity" },
    { price: undefined }, { categoryId: undefined }, { categoryId: "nope" }, { condition: "broken" }, { format: "raffle" },
    { categoryId: "00000000-0000-0000-0000-000000000000" },
  ]) {
    assert.equal(code(await make(extra)), "invalid_input", JSON.stringify(extra));
  }
  for (const auction of [
    { startPrice: 100, bidIncrement: 10, durationHours: 0 },
    { startPrice: 100, bidIncrement: 10, durationHours: 337 },
    { startPrice: 100, bidIncrement: 0, durationHours: 5 },
    { startPrice: 100, bidIncrement: 10, durationHours: 5, reservePrice: 50 },
    { startPrice: 100, bidIncrement: 10, durationHours: 5, buyNowPrice: 100 },
    { startPrice: 100, bidIncrement: 10, durationHours: 5, reservePrice: 300, buyNowPrice: 200 },
  ]) {
    assert.equal(code(await make({ format: "auction", auction })), "invalid_input", JSON.stringify(auction));
  }
});

test("an auction's clock starts at publishing, not at drafting", async () => {
  const seller = await db.person();
  const draft = value(await seller.createListing({
    ...db.basics, format: "auction", auction: { startPrice: 100, bidIncrement: 10, durationHours: 24, reservePrice: 400 },
  }));
  await db.sql(
    `update public.auctions set starts_at = starts_at - interval '3 days', ends_at = ends_at - interval '3 days',
       original_ends_at = original_ends_at - interval '3 days' where listing_id = $1`, [draft.id]);
  const live = value(await seller.publishListing(draft.id));
  const hours = (Date.parse(live.auction!.endsAt) - Date.now()) / 3_600_000;
  assert.ok(Math.abs(hours - 24) < 0.1, String(hours));
  assert.deepEqual(value(await seller.getMyAuctionTerms(draft.id)), {
    startPrice: 100, bidIncrement: 10, reservePrice: 400, buyNowPrice: null, durationHours: 24,
  });
  assert.equal(code(await (await db.person()).getMyAuctionTerms(draft.id)), "not_found");
});

test("only the seller edits, and only while it is safe to", async () => {
  const [seller, other] = [await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  assert.equal(code(await other.updateListing(listing.id, { price: 1 })), "not_allowed");
  const changed = value(await seller.updateListing(listing.id, { price: 900, handoffLocation: "Library gate" }));
  assert.equal(changed.price, 900);
  assert.equal(changed.handoffLocation, "Library gate");
  assert.equal(changed.title, db.basics.title);

  const auction = await db.auction(seller);
  assert.equal(value(await seller.updateListing(auction.id, { title: "Better title" })).title, "Better title");
  value(await other.placeBid(auction.id, 150));
  assert.equal(code(await seller.updateListing(auction.id, { title: "Bait and switch" })), "conflict");
  assert.equal(code(await seller.removeListing(auction.id)), "conflict");
});

test("removing deletes a draft and takes a published listing down", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const draft = value(await seller.createListing({ ...db.basics, format: "fixed_price", price: 10 }));
  value(await seller.removeListing(draft.id));
  assert.equal(code(await seller.getListing(draft.id)), "not_found");
  const live = await db.fixedPrice(seller);
  const offer = value(await buyer.makeOffer(live.id, 500));
  assert.equal(code(await buyer.removeListing(live.id)), "not_allowed");
  value(await seller.removeListing(live.id));
  assert.equal(code(await buyer.getListing(live.id)), "not_found");
  assert.equal(code(await seller.answerOffer(offer.id, { action: "accept" })), "conflict");
});

test("photos must be reserved by the same student, and are listed for cleanup only when unused", async () => {
  const [seller, other] = [await db.person(), await db.person()];
  const reserved = value(await seller.reservePhotoUpload("image/jpeg", 500_000));
  assert.match(reserved.storagePath, new RegExp(`^[0-9a-f-]{36}/${seller.id}/[0-9a-f-]{36}\\.jpg$`));
  assert.equal(code(await seller.reservePhotoUpload("image/webp", 2 * 1024 * 1024 + 1)), "invalid_input");
  assert.equal(code(await seller.reservePhotoUpload("image/gif" as never, 10)), "invalid_input");
  const spare = value(await seller.reservePhotoUpload("image/webp", 10));
  assert.match(spare.storagePath, /\.webp$/);

  const listing = await db.fixedPrice(seller);
  const theirs = await db.fixedPrice(other);
  assert.equal(code(await other.setListingImages(theirs.id, [photo(reserved.storagePath)])), "invalid_input");
  assert.equal(code(await seller.setListingImages(listing.id, [photo("made/up/key.webp")])), "invalid_input");
  const saved = value(await seller.setListingImages(listing.id, [photo(reserved.storagePath)]));
  assert.deepEqual(saved.images, [photo(reserved.storagePath)]);
  assert.deepEqual(saved.coverImage, photo(reserved.storagePath));

  await assert.rejects(db.sqlAs(seller.id, "select * from public.list_unused_photos(10)"), /permission denied/);
  assert.deepEqual(await db.sql("select * from public.list_unused_photos(10)"), []);
  await db.sql("update public.photo_uploads set created_at = now() - interval '25 hours'");
  assert.deepEqual(await db.sql("select * from public.list_unused_photos(10)"), [{ storage_path: spare.storagePath }]);
  // Once handed to cleanup, the photo may be gone, so it can't be attached any more.
  assert.equal(code(await seller.setListingImages(listing.id, [photo(spare.storagePath)])), "invalid_input");
  await db.sql("select public.mark_photos_deleted($1)", [[spare.storagePath, reserved.storagePath]]);
  const left = await db.sql("select storage_path from public.photo_uploads where owner_id = $1", [seller.id]);
  assert.deepEqual(left, [{ storage_path: reserved.storagePath }]);
});

test("a student can reserve 60 photos a day", async () => {
  const seller = await db.person();
  for (let i = 0; i < 60; i++) value(await seller.reservePhotoUpload("image/webp", 10));
  assert.equal(code(await seller.reservePhotoUpload("image/webp", 10)), "rate_limited");
});

test("search filters, tolerates typos, and hides what is not for sale", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const books = value(await seller.listCategories()).find((c) => c.slug === "books")!;
  const kettle = await db.fixedPrice(seller, { title: "Prestige electric kettle", price: 700, condition: "fair" });
  const novel = await db.fixedPrice(seller, { title: "Dune paperback novel", price: 200, categoryId: books.id });
  const sold = await db.fixedPrice(seller, { title: "Another kettle", price: 700 });
  value(await (await db.person()).buyNow(sold.id));
  const ids = async (filters: Parameters<typeof buyer.searchListings>[0]) =>
    value(await buyer.searchListings(filters)).items.map((item) => item.id);

  assert.deepEqual(await ids({ text: "kettles" }), [kettle.id]);
  assert.deepEqual(await ids({ text: "ketle" }), [kettle.id]);
  assert.deepEqual(await ids({ text: "100%_" }), []);
  assert.deepEqual(await ids({ categorySlug: "books" }), [novel.id]);
  assert.deepEqual(await ids({ text: "kettle", conditions: ["new", "fair"] }), [kettle.id]);
  assert.deepEqual(await ids({ text: "kettle", conditions: ["new"] }), []);
  assert.deepEqual(await ids({ categorySlug: "books", minPrice: 201 }), []);
  assert.deepEqual(await ids({ categorySlug: "books", maxPrice: 200 }), [novel.id]);
  assert.equal(code(await buyer.searchListings({ sort: "cheapest" as never })), "invalid_input");
});

test("search sorts by the live price and pages without gaps or repeats", async () => {
  const [seller, buyer] = [await db.person(), await db.person()];
  const text = "zebra";
  const title = "Zebra print rug";
  for (const price of [300, 100, 300, 500, 200]) await db.fixedPrice(seller, { title, price });
  const auction = await db.auction(seller, { startPrice: 250 });
  value(await seller.updateListing(auction.id, { title }));
  const later = await db.auction(seller, { startPrice: 50, durationHours: 48 });
  value(await seller.updateListing(later.id, { title }));

  for (const sort of ["price_asc", "price_desc", "newest"] as const) {
    const all = value(await buyer.searchListings({ text, sort })).items;
    assert.equal(all.length, 7);
    const paged = [];
    let cursor: string | null = null;
    do {
      const page: Page<ListingCard> = value(await buyer.searchListings({ text, sort, cursor, limit: 2 }));
      paged.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    assert.deepEqual(paged.map((l) => l.id), all.map((l) => l.id));
    if (sort !== "newest") {
      const sign = sort === "price_asc" ? 1 : -1;
      const prices = all.map((l) => l.price);
      assert.deepEqual(prices, [...prices].sort((a, b) => sign * (a - b)));
    }
  }
  const ending = value(await buyer.searchListings({ text, sort: "ending_soon" })).items;
  assert.deepEqual(ending.map((l) => l.id), [auction.id, later.id]);
  assert.equal(code(await buyer.searchListings({ cursor: "garbage" })), "invalid_input");
  assert.equal(code(await buyer.searchListings({ limit: 1000 })), "invalid_input");
});

test("saved items show as saved to that person only", async () => {
  const [seller, fan, other] = [await db.person(), await db.person(), await db.person()];
  const listing = await db.fixedPrice(seller);
  value(await fan.setFavorite(listing.id, true));
  value(await fan.setFavorite(listing.id, true));
  assert.equal(value(await fan.getListing(listing.id)).isFavorite, true);
  assert.equal(value(await other.getListing(listing.id)).isFavorite, false);
  assert.equal(value(await other.getListing(listing.id)).favoriteCount, 1);
  assert.deepEqual(value(await fan.listFavorites()).items.map((l) => l.id), [listing.id]);
  value(await fan.setFavorite(listing.id, false));
  assert.deepEqual(value(await fan.listFavorites()).items, []);
});

test("my listings include drafts; another person's page does not", async () => {
  const [seller, other] = [await db.person(), await db.person()];
  const live = await db.fixedPrice(seller);
  const draft = value(await seller.createListing({ ...db.basics, format: "fixed_price", price: 10 }));
  assert.deepEqual(value(await seller.listMyListings()).items.map((l) => l.id), [draft.id, live.id]);
  assert.deepEqual(value(await seller.listMyListings({ status: "draft" })).items.map((l) => l.id), [draft.id]);
  assert.deepEqual(value(await other.listPersonListings(seller.id)).items.map((l) => l.id), [live.id]);
});

test("profile updates change only the fields given", async () => {
  const me = await db.person("Ravi");
  value(await me.updateProfile({ bio: "Third year" }));
  const profile = value(await me.updateProfile({ displayName: "Ravi K" }));
  assert.equal(profile.displayName, "Ravi K");
  assert.equal(profile.bio, "Third year");
  assert.equal(profile.role, "student");
  assert.equal(code(await me.updateProfile({ displayName: "R" })), "invalid_input");
  assert.equal(code(await me.updateProfile({ avatarPath: "https://tracker.example/x.png" })), "invalid_input");
  const { storagePath } = value(await me.reservePhotoUpload("image/webp", 10));
  assert.equal(value(await me.updateProfile({ avatarPath: storagePath })).avatarPath, storagePath);
  await db.sql("update public.photo_uploads set created_at = now() - interval '25 hours' where owner_id = $1", [me.id]);
  const unused = await db.sql("select * from public.list_unused_photos(100)");
  assert.ok(!unused.some((row) => row.storage_path === storagePath));
  assert.equal(value(await (await db.person()).getProfile(me.id)).bio, "Third year");
  assert.equal(code(await (await db.person("Out", "other.edu")).getProfile(me.id)), "not_found");
});
