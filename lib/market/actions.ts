"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ME, categories, db, personOf } from "./sample";
import type { ActionResult, ListingInput, Message, ReportReason } from "./types";

// Sample-data implementations. Signatures are the contract the components rely on.
// Expected failures are returned, never thrown. Messages are shown to the student as written.

const done: ActionResult = { ok: true, data: null };
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const find = (id: string) => db().listings.find((l) => l.id === id);

function agree(listingId: string, buyerId: string, price: number) {
  const s = db();
  const l = find(listingId)!;
  l.status = "reserved";
  const id = `d${s.deals.length + 1}`;
  s.deals.unshift({
    id, listing: { id: l.id, title: l.title, photo: l.photos[0] ?? null, category: categories.find((c) => c.slug === l.category)! },
    role: buyerId === ME ? "buyer" : "seller", other: personOf(buyerId === ME ? l.sellerId : buyerId), price, status: "pending_handoff",
    dueAt: new Date(Date.now() + 72 * 3_600_000).toISOString(), confirmedByMe: false, confirmedByOther: false, reviewedByMe: false,
  });
  return id;
}

export async function saveListing(input: ListingInput): Promise<ActionResult<{ id: string }>> {
  const s = db();
  const existing = input.id ? find(input.id) : undefined;
  if (input.id && existing?.sellerId !== ME) return fail("You can only edit your own listings.");
  const now = new Date();
  const wasLive = existing?.status === "published";
  const live = input.publish || wasLive;
  const { publish: _publish, auction, id: _id, ...fields } = input;
  const row = {
    ...fields, id: existing?.id ?? `l${s.listings.length + 1}`, sellerId: ME, status: live ? "published" as const : "draft" as const,
    publishedAt: existing?.publishedAt ?? (live ? now.toISOString() : null),
    auction: wasLive ? existing.auction : auction && {
      ...auction, currentPrice: auction.startPrice, bidCount: 0, startsAt: now.toISOString(),
      endsAt: new Date(now.getTime() + auction.durationHours * 3_600_000).toISOString(), leaderId: null, leaderMax: 0, myMax: null,
    },
  };
  if (existing) Object.assign(existing, row); else s.listings.unshift(row);
  return { ok: true, data: { id: row.id } };
}

export async function removeListing(listingId: string): Promise<ActionResult> {
  const l = find(listingId);
  if (l?.sellerId !== ME) return fail("You can only remove your own listings.");
  if (l.auction?.bidCount) return fail("This auction already has bids, so it can't be removed.");
  l.status = "removed";
  return done;
}

/** `maximum` is private. The price rises only as far as other bids push it. */
export async function placeBid(listingId: string, maximum: number): Promise<ActionResult<{ leading: boolean }>> {
  const a = find(listingId)?.auction;
  if (!a || new Date(a.endsAt).getTime() <= Date.now()) return fail("This auction has ended.");
  if (a.leaderId === ME) {
    if (maximum <= a.leaderMax) return fail("Your new maximum must be higher than your current one.");
    a.leaderMax = a.myMax = maximum;
  } else {
    if (maximum < (a.bidCount ? a.currentPrice + a.increment : a.startPrice)) return fail("The price has moved. Enter a higher maximum.");
    a.myMax = maximum;
    if (maximum > a.leaderMax) {
      a.currentPrice = a.leaderId ? Math.min(maximum, a.leaderMax + a.increment) : a.startPrice;
      a.leaderId = ME;
      a.leaderMax = maximum;
    } else a.currentPrice = Math.min(a.leaderMax, maximum + a.increment);
  }
  a.bidCount += 1;
  refresh();
  return { ok: true, data: { leading: a.leaderId === ME } };
}

export async function buyNow(listingId: string): Promise<ActionResult<{ dealId: string }>> {
  const l = find(listingId);
  const price = l?.auction ? (l.auction.bidCount ? null : l.auction.buyNowPrice) : l?.price;
  if (!l || !price || l.status !== "published") return fail("Someone else got this item first.");
  return { ok: true, data: { dealId: agree(l.id, ME, price) } };
}

export async function makeOffer(listingId: string, amount: number): Promise<ActionResult> {
  const l = find(listingId);
  if (!l?.acceptsOffers || l.status !== "published") return fail("This item no longer takes offers.");
  const s = db();
  s.offers.unshift({
    id: `o${s.offers.length + 1}`, listing: { id: l.id, title: l.title }, buyer: personOf(ME), amount, status: "pending", from: "buyer",
    expiresAt: new Date(Date.now() + 48 * 3_600_000).toISOString(), createdAt: new Date().toISOString(),
  });
  refresh();
  return done;
}

/** `amount` is required for a counter-offer. Withdraw is for the side that made the offer. */
export async function respondToOffer(offerId: string, response: "accept" | "decline" | "withdraw" | "counter", amount?: number): Promise<ActionResult> {
  const s = db();
  const o = s.offers.find((x) => x.id === offerId);
  if (o?.status !== "pending") return fail("This offer is no longer open.");
  if (response === "counter") {
    if (!amount) return fail("Enter an amount for your counter-offer.");
    o.status = "countered";
    s.offers.unshift({ ...o, id: `o${s.offers.length + 1}`, amount, status: "pending", from: o.from === "buyer" ? "seller" : "buyer", createdAt: new Date().toISOString() });
  } else {
    o.status = response === "accept" ? "accepted" : response === "decline" ? "declined" : "withdrawn";
    if (response === "accept") agree(o.listing.id, o.buyer.id, o.amount);
  }
  refresh();
  return done;
}

export async function toggleSaved(listingId: string, saved: boolean): Promise<ActionResult> {
  if (saved) db().saved.add(listingId); else db().saved.delete(listingId);
  return done;
}

/** Opens the existing conversation about this item, or starts one. Pass `buyerId` when the seller starts it. */
export async function startConversation(listingId: string, buyerId?: string): Promise<ActionResult<{ conversationId: string }>> {
  const s = db();
  const l = find(listingId);
  if (!l) return fail("This item is no longer listed.");
  const otherId = buyerId ?? l.sellerId;
  let c = s.conversations.find((x) => x.listing.id === listingId && x.other.id === otherId);
  if (!c) {
    c = { id: `c${s.conversations.length + 1}`, other: personOf(otherId), unread: 0, messages: [], listing: { id: l.id, title: l.title, photo: l.photos[0] ?? null, category: categories.find((x) => x.slug === l.category)!, status: l.status } };
    s.conversations.unshift(c);
  }
  return { ok: true, data: { conversationId: c.id } };
}

export async function sendMessage(conversationId: string, body: string): Promise<ActionResult<Message>> {
  const c = db().conversations.find((x) => x.id === conversationId);
  if (!c) return fail("This conversation is no longer available.");
  const message: Message = { id: crypto.randomUUID(), senderId: ME, body, sentAt: new Date().toISOString() };
  c.messages.push(message);
  return { ok: true, data: message };
}

export async function markConversationRead(conversationId: string): Promise<ActionResult> {
  const c = db().conversations.find((x) => x.id === conversationId);
  if (c?.unread) { c.unread = 0; refresh(); }
  return done;
}

export async function markNotificationsRead(): Promise<ActionResult> {
  db().notifications.forEach((n) => { n.read = true; });
  refresh();
  return done;
}

export async function confirmHandoff(dealId: string): Promise<ActionResult> {
  const d = db().deals.find((x) => x.id === dealId);
  if (!d) return fail("This deal is no longer available.");
  d.confirmedByMe = true;
  if (d.confirmedByOther) d.status = "completed";
  refresh();
  return done;
}

export async function cancelDeal(dealId: string, reason: string): Promise<ActionResult> {
  const d = db().deals.find((x) => x.id === dealId);
  if (d?.status !== "pending_handoff") return fail("This deal can no longer be cancelled.");
  if (!reason.trim()) return fail("Say why you are cancelling.");
  d.status = "cancelled";
  refresh();
  return done;
}

export async function leaveReview(dealId: string, rating: number, _body: string | null): Promise<ActionResult> {
  const d = db().deals.find((x) => x.id === dealId);
  if (!d || rating < 1 || rating > 5) return fail("Choose a rating from 1 to 5.");
  d.reviewedByMe = true;
  refresh();
  return done;
}

export async function updateProfile(input: { name: string; bio: string | null }): Promise<ActionResult> {
  if (input.name.trim().length < 2) return { ok: false, message: "Check the highlighted field.", fieldErrors: { name: "Use at least 2 characters." } };
  const s = db();
  s.viewer.name = s.people.find((p) => p.id === ME)!.name = input.name.trim();
  s.bios[ME] = input.bio ?? "";
  refresh();
  return done;
}

export async function blockPerson(personId: string, blocked: boolean): Promise<ActionResult> {
  if (blocked) db().blocked.add(personId); else db().blocked.delete(personId);
  refresh();
  return done;
}

export async function report(_target: { type: "listing" | "person"; id: string }, _reason: ReportReason, _details: string | null): Promise<ActionResult> {
  return done;
}

export async function signOut(): Promise<void> {
  redirect("/login");
}
