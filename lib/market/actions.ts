"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type * as B from "@/lib/backend/types";
import { createClient } from "@/lib/supabase/server";
import { toMessage } from "./map";
import { getSession } from "./session";
import type { ActionResult, ListingInput, Message, ReportDecision, ReportReason } from "./types";

// Writes for the screens. The database checks every rule again, as the signed-in
// student. Expected failures are returned with a message to show, never thrown.

type Failure = Extract<ActionResult, { ok: false }>;

const done: ActionResult = { ok: true, data: null };
const fail = (message: string, fieldErrors?: Record<string, string>): Failure => ({ ok: false, message, fieldErrors });

/** Reloads the page's data after a success, and returns nothing but the outcome. */
function finish(result: B.Result<unknown>): ActionResult {
  if (!result.ok) return fail(result.error.message);
  refresh();
  return done;
}

function checkListing(input: ListingInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = input.title.trim().length;
  const description = input.description.trim().length;
  if (title < 3 || title > 100) errors.title = "Use 3 to 100 characters.";
  if (description < 10 || description > 3000) errors.description = "Use 10 to 3,000 characters.";
  if (input.format === "fixed_price" && !(Number(input.price) > 0)) errors.price = "Enter a price above zero.";
  if (input.format === "auction") {
    const terms = input.auction;
    if (!terms || !(terms.startPrice > 0)) errors.startPrice = "Enter a starting price above zero.";
    if (!terms || !(terms.increment > 0)) errors.increment = "Enter an increment above zero.";
    if (terms?.reservePrice && terms.reservePrice < terms.startPrice) errors.reservePrice = "Use at least the starting price.";
    if (terms?.buyNowPrice && terms.buyNowPrice <= terms.startPrice) errors.buyNowPrice = "Use more than the starting price.";
  }
  return errors;
}

export async function saveListing(input: ListingInput): Promise<ActionResult<{ id: string }>> {
  const { backend } = await getSession();

  const fieldErrors = checkListing(input);
  const categories = await backend.listCategories();
  if (!categories.ok) return fail(categories.error.message);
  const category = categories.data.find((c) => c.slug === input.category);
  if (!category) fieldErrors.category = "Choose a category.";
  if (!category || Object.keys(fieldErrors).length) return fail("Check the highlighted fields.", fieldErrors);

  const title = input.title.trim();
  const basics = {
    title,
    description: input.description.trim(),
    condition: input.condition,
    categoryId: category.id,
    handoffLocation: input.handoffLocation?.trim() || null,
  };
  const auction = input.auction && {
    startPrice: input.auction.startPrice,
    bidIncrement: input.auction.increment,
    reservePrice: input.auction.reservePrice,
    buyNowPrice: input.auction.buyNowPrice,
    durationHours: input.auction.durationHours,
  };
  const fixed = { price: input.price ?? 0, acceptsOffers: input.acceptsOffers };

  let saved: B.Result<B.Listing>;
  if (input.id) {
    const current = await backend.getListing(input.id);
    if (!current.ok) return fail(current.error.message);
    // Auction terms are fixed once the auction is live.
    const terms = input.format === "fixed_price" ? fixed
      : current.data.status === "draft" && auction ? { auction } : {};
    saved = await backend.updateListing(input.id, { ...basics, ...terms });
  } else {
    saved = await backend.createListing(input.format === "auction"
      ? { ...basics, format: "auction", auction: auction! }
      : { ...basics, format: "fixed_price", ...fixed });
  }
  if (!saved.ok) return fail(saved.error.message);

  const { id, status } = saved.data;
  let next: B.Result<B.Listing> = await backend.setListingImages(id, input.photos.map((photo) => ({
    storagePath: photo.path,
    altText: photo.alt.trim().length >= 3 ? photo.alt.trim().slice(0, 180) : title,
    width: photo.width,
    height: photo.height,
  })));
  if (next.ok && input.publish && status === "draft") next = await backend.publishListing(id);
  if (!next.ok) {
    // The form still holds everything, so a retry should not leave a second draft behind.
    if (!input.id) await backend.removeListing(id);
    return fail(next.error.message);
  }
  return { ok: true, data: { id } };
}

export async function removeListing(listingId: string): Promise<ActionResult> {
  const { backend } = await getSession();
  const result = await backend.removeListing(listingId);
  return result.ok ? done : fail(result.error.message);
}

/** `maximum` is private. The price rises only as far as other bids push it. */
export async function placeBid(listingId: string, maximum: number): Promise<ActionResult<{ leading: boolean }>> {
  const { backend } = await getSession();
  const result = await backend.placeBid(listingId, maximum);
  if (!result.ok) return fail(result.error.message);
  refresh();
  return { ok: true, data: { leading: result.data.isLeading } };
}

export async function buyNow(listingId: string): Promise<ActionResult<{ dealId: string }>> {
  const { backend } = await getSession();
  const result = await backend.buyNow(listingId);
  return result.ok ? { ok: true, data: { dealId: result.data.id } } : fail(result.error.message);
}

export async function makeOffer(listingId: string, amount: number): Promise<ActionResult> {
  const { backend } = await getSession();
  return finish(await backend.makeOffer(listingId, amount));
}

/** `amount` is required for a counter-offer. Withdraw is for the side that made the offer. */
export async function respondToOffer(offerId: string, response: "accept" | "decline" | "withdraw" | "counter", amount?: number): Promise<ActionResult> {
  const { backend } = await getSession();
  if (response === "withdraw") return finish(await backend.withdrawOffer(offerId));
  if (response !== "counter") return finish(await backend.answerOffer(offerId, { action: response }));
  if (!amount || amount <= 0) return fail("Enter an amount for your counter-offer.");
  return finish(await backend.answerOffer(offerId, { action: "counter", amount }));
}

export async function toggleSaved(listingId: string, saved: boolean): Promise<ActionResult> {
  const { backend } = await getSession();
  const result = await backend.setFavorite(listingId, saved);
  return result.ok ? done : fail(result.error.message);
}

/** Opens the existing conversation about this item, or starts one. Pass `buyerId` when the seller starts it. */
export async function startConversation(listingId: string, buyerId?: string): Promise<ActionResult<{ conversationId: string }>> {
  const { backend } = await getSession();
  const result = await backend.startConversation(listingId, buyerId);
  return result.ok ? { ok: true, data: { conversationId: result.data.id } } : fail(result.error.message);
}

export async function sendMessage(conversationId: string, body: string): Promise<ActionResult<Message>> {
  const { backend } = await getSession();
  const result = await backend.sendMessage(conversationId, body);
  return result.ok ? { ok: true, data: toMessage(result.data) } : fail(result.error.message);
}

export async function markConversationRead(conversationId: string): Promise<ActionResult> {
  const { backend } = await getSession();
  return finish(await backend.markConversationRead(conversationId));
}

export async function markNotificationsRead(): Promise<ActionResult> {
  const { backend } = await getSession();
  return finish(await backend.markNotificationsRead());
}

export async function confirmHandoff(dealId: string): Promise<ActionResult> {
  const { backend } = await getSession();
  return finish(await backend.confirmHandoff(dealId));
}

export async function cancelDeal(dealId: string, reason: string): Promise<ActionResult> {
  if (!reason.trim()) return fail("Say why you are cancelling.");
  const { backend } = await getSession();
  return finish(await backend.cancelDeal(dealId, reason.trim()));
}

export async function leaveReview(dealId: string, rating: number, body: string | null): Promise<ActionResult> {
  const { backend } = await getSession();
  return finish(await backend.submitReview(dealId, rating, body?.trim() || null));
}

export async function updateProfile(input: { name: string; bio: string | null }): Promise<ActionResult> {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 60) {
    return fail("Check the highlighted field.", { name: "Use 2 to 60 characters." });
  }
  const { backend } = await getSession();
  return finish(await backend.updateProfile({ displayName: name, bio: input.bio?.trim() || null }));
}

export async function blockPerson(personId: string, blocked: boolean): Promise<ActionResult> {
  const { backend } = await getSession();
  return finish(await backend.setBlocked(personId, blocked));
}

/** Reporting a deal pauses it until an admin decides. */
export async function report(target: { type: "listing" | "person" | "deal"; id: string }, reason: ReportReason, details: string | null): Promise<ActionResult> {
  const { backend } = await getSession();
  const result = await backend.submitReport(
    target.type === "listing" ? { listingId: target.id } : target.type === "deal" ? { dealId: target.id } : { userId: target.id },
    reason === "prohibited" ? "prohibited_item" : reason,
    details?.trim() || null,
  );
  return finish(result);
}

/** Admins only. The database refuses anyone else, and an admin who is part of the report. */
export async function resolveReport(reportId: string, decision: ReportDecision): Promise<ActionResult> {
  const { backend } = await getSession();
  return finish(await backend.resolveReport(reportId, decision));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
