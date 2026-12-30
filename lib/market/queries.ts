import "server-only";
import { cache } from "react";
import type { Result } from "@/lib/backend/types";
import { signView } from "@/lib/photos/storage";
import {
  toAuction, toCard, toCategory, toConversation, toDeal, toMessage, toNotification, toOffer,
  toPerson, toPhoto, toReport, toReview, toSeller,
} from "./map";
import { getSession } from "./session";
import type {
  Activity, Category, Conversation, ConversationSummary, EditableListing, ListingCard,
  ListingDetail, ListingFilters, Notification, Page, Profile, Report, ReportStatus, Viewer,
} from "./types";

// Reads for the pages. Null means "not found or not allowed". A failure of the
// service itself throws, so that the page shows its error state, not a false "not found".

const LIST_LIMIT = 48;

function required<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`Backend read failed: ${result.error.code}`);
  return result.data;
}

function optional<T>(result: Result<T>): T | null {
  if (result.ok) return result.data;
  // A malformed id in the address is simply a page that does not exist.
  if (["not_found", "not_allowed", "invalid_input"].includes(result.error.code)) return null;
  return required(result);
}

const cards = (items: Parameters<typeof toCard>[0][]) => Promise.all(items.map((l) => toCard(l, signView)));

/** The signed-in student, or null when signed out, suspended or banned. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const { userId, email, backend } = await getSession();
  if (!userId) return null;
  const result = await backend.getMe();
  if (!result.ok && result.error.code === "not_signed_in") return null;
  const me = required(result);
  return {
    ...await toPerson(me, signView),
    email,
    campus: me.institution.name,
    unreadMessages: me.unreadConversations,
    unreadNotifications: me.unreadNotifications,
    isAdmin: me.role === "admin",
  };
});

export const listCategories = cache(async (): Promise<Category[]> => {
  const { backend } = await getSession();
  return required(await backend.listCategories()).map(toCategory);
});

export async function searchListings(filters: ListingFilters): Promise<Page<ListingCard>> {
  const { backend } = await getSession();
  const result = await backend.searchListings({
    text: filters.q?.trim() || undefined,
    categorySlug: filters.category,
    format: filters.format,
    conditions: filters.condition && [filters.condition],
    minPrice: filters.min,
    maxPrice: filters.max,
    sort: filters.sort === "ending" ? "ending_soon" : filters.sort,
    cursor: filters.cursor,
  });
  // Filters come from the address bar, so nonsense there means no matches.
  const page = optional(result) ?? { items: [], nextCursor: null };
  return { items: await cards(page.items), nextCursor: page.nextCursor };
}

/** Live auctions, soonest to end first. */
export async function getEndingSoon(limit: number): Promise<ListingCard[]> {
  const { backend } = await getSession();
  return cards(required(await backend.searchListings({ sort: "ending_soon", limit })).items);
}

export const getListing = cache(async (id: string): Promise<ListingDetail | null> => {
  const { userId, backend } = await getSession();
  const listing = optional(await backend.getListing(id));
  if (!listing || !userId) return null;

  const [card, photos, offers] = await Promise.all([
    toCard(listing, signView),
    Promise.all(listing.images.map((image) => toPhoto(image, signView))),
    listing.format === "fixed_price"
      ? backend.listOffers(listing.isMine ? "seller" : "buyer", { listingId: id, limit: LIST_LIMIT }).then(required)
      : null,
  ]);
  return {
    ...card,
    description: listing.description,
    photos,
    handoffLocation: listing.handoffLocation,
    publishedAt: listing.publishedAt,
    seller: await toSeller(listing.seller, listing.sellerJoinedAt, signView),
    isMine: listing.isMine,
    auction: listing.auction && toAuction(listing.auction),
    offers: await Promise.all(offers?.items.map((offer) => toOffer(offer, userId, signView)) ?? []),
    dealId: listing.dealId,
  };
});

/** The seller's own listing for the edit form. Null when it is not theirs or can no longer be edited. */
export async function getEditableListing(id: string): Promise<EditableListing | null> {
  const { backend } = await getSession();
  const listing = optional(await backend.getListing(id));
  if (!listing?.isMine || !["draft", "published"].includes(listing.status) || listing.auction?.bidCount) return null;

  const [photos, terms] = await Promise.all([
    Promise.all(listing.images.map((image) => toPhoto(image, signView))),
    listing.format === "auction" ? backend.getMyAuctionTerms(id).then(required) : null,
  ]);
  return {
    id,
    status: listing.status,
    title: listing.title,
    description: listing.description,
    category: listing.category?.slug ?? "other",
    condition: listing.condition,
    format: listing.format,
    price: listing.format === "fixed_price" ? listing.price : null,
    acceptsOffers: listing.acceptsOffers,
    handoffLocation: listing.handoffLocation,
    photos,
    auction: terms && {
      startPrice: terms.startPrice,
      increment: terms.bidIncrement,
      reservePrice: terms.reservePrice ?? null,
      buyNowPrice: terms.buyNowPrice ?? null,
      durationHours: terms.durationHours,
    },
    termsLocked: listing.format === "auction" && listing.status === "published",
  };
}

export async function getSaved(): Promise<ListingCard[]> {
  const { backend } = await getSession();
  return cards(required(await backend.listFavorites({ limit: LIST_LIMIT })).items);
}

export async function getActivity(): Promise<Activity> {
  const { userId, backend } = await getSession();
  const options = { limit: LIST_LIMIT };
  const [deals, received, sent, bids, listings] = await Promise.all([
    backend.listDeals(options).then(required),
    backend.listOffers("seller", options).then(required),
    backend.listOffers("buyer", options).then(required),
    backend.listMyBids(options).then(required),
    backend.listMyListings(options).then(required),
  ]);
  return {
    deals: await Promise.all(deals.items.map((deal) => toDeal(deal, signView))),
    offers: await Promise.all([...received.items, ...sent.items]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((offer) => toOffer(offer, userId ?? "", signView))),
    bids: await Promise.all(bids.items.map(async (bid) => ({
      listing: await toCard(bid, signView),
      maximum: bid.auction?.myMaximum ?? 0,
      leading: bid.auction?.isLeading ?? false,
    }))),
    listings: await cards(listings.items.filter((listing) => listing.status !== "removed")),
  };
}

export async function getConversations(): Promise<ConversationSummary[]> {
  const { backend } = await getSession();
  const { items } = required(await backend.listConversations({ limit: LIST_LIMIT }));
  return Promise.all(items.map((conversation) => toConversation(conversation, signView)));
}

export async function getConversation(id: string): Promise<Conversation | null> {
  const { backend } = await getSession();
  const [found, messages] = await Promise.all([
    backend.getConversation(id).then(optional),
    backend.listMessages(id, { limit: LIST_LIMIT }).then(optional),
  ]);
  if (!found || !messages) return null;
  const { unread: _unread, lastMessage: _last, ...conversation } = await toConversation(found, signView);
  return { ...conversation, messages: messages.items.map(toMessage).reverse() };
}

export async function getProfile(id: string): Promise<Profile | null> {
  const { userId, backend } = await getSession();
  const profile = optional(await backend.getProfile(id));
  if (!profile) return null;
  const [listings, reviews, blocked] = await Promise.all([
    backend.listPersonListings(id, { limit: LIST_LIMIT }).then(required),
    backend.listReviews(id, { limit: LIST_LIMIT }).then(required),
    backend.listBlocked().then(required),
  ]);
  return {
    ...await toSeller(profile, profile.joinedAt, signView),
    bio: profile.bio,
    isMe: id === userId,
    blockedByMe: blocked.some((person) => person.id === id),
    listings: await cards(listings.items.filter((listing) => listing.status === "published")),
    reviews: await Promise.all(reviews.items.map((review) => toReview(review, signView))),
  };
}

export async function getNotifications(): Promise<Notification[]> {
  const { backend } = await getSession();
  return required(await backend.listNotifications({ limit: LIST_LIMIT })).items.map(toNotification);
}

/** Reports from this campus, newest first. Null when the viewer isn't an admin. */
export async function getReports(status: ReportStatus, cursor?: string): Promise<Page<Report> | null> {
  const { userId, backend } = await getSession();
  const page = optional(await backend.listReports({ status, cursor }));
  if (!userId || !page) return null;
  return {
    items: await Promise.all(page.items.map((r) => toReport(r, userId, signView))),
    nextCursor: page.nextCursor,
  };
}
