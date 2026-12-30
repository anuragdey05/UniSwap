import "server-only";
import { ME, categories, db, type SampleListing } from "./sample";
import type {
  Activity, AuctionState, Category, Conversation, ConversationSummary, EditableListing, ListingCard,
  ListingDetail, ListingFilters, Notification, Page, Profile, Viewer,
} from "./types";

// Sample-data implementations. Signatures are the contract the pages rely on.
// Functions that return null mean "not found or not allowed".

const PAGE_SIZE = 24;
const categoryOf = (slug: string) => categories.find((c) => c.slug === slug) ?? categories[categories.length - 1];
const priceOf = (l: SampleListing) => l.auction?.currentPrice ?? l.price ?? 0;

function toCard(l: SampleListing): ListingCard {
  return {
    id: l.id, title: l.title, format: l.format, status: l.status, price: l.price, acceptsOffers: l.acceptsOffers,
    condition: l.condition, category: categoryOf(l.category), photo: l.photos[0] ?? null,
    auction: l.auction && { currentPrice: l.auction.currentPrice, bidCount: l.auction.bidCount, endsAt: l.auction.endsAt },
    saved: db().saved.has(l.id),
  };
}

function toAuction(l: SampleListing): AuctionState | null {
  const a = l.auction;
  if (!a) return null;
  return {
    currentPrice: a.currentPrice, bidCount: a.bidCount, endsAt: a.endsAt, startsAt: a.startsAt, startPrice: a.startPrice,
    increment: a.increment, minimumBid: a.bidCount ? a.currentPrice + a.increment : a.startPrice, buyNowPrice: a.bidCount ? null : a.buyNowPrice,
    reserve: a.reservePrice === null ? "none" : a.leaderMax >= a.reservePrice ? "met" : "not_met",
    ended: new Date(a.endsAt).getTime() <= Date.now(),
    mine: a.myMax === null ? null : { leading: a.leaderId === ME, maximum: a.myMax },
  };
}

/** The signed-in student, or null when signed out. */
export async function getViewer(): Promise<Viewer | null> {
  const { viewer, conversations, notifications } = db();
  return {
    ...viewer,
    unreadMessages: conversations.reduce((sum, c) => sum + c.unread, 0),
    unreadNotifications: notifications.filter((n) => !n.read).length,
  };
}

export async function listCategories(): Promise<Category[]> {
  return categories;
}

export async function searchListings(filters: ListingFilters): Promise<Page<ListingCard>> {
  const q = filters.q?.toLowerCase();
  const rows = db().listings.filter((l) =>
    l.status === "published" &&
    (!q || `${l.title} ${l.description}`.toLowerCase().includes(q)) &&
    (!filters.category || l.category === filters.category) &&
    (!filters.format || l.format === filters.format) &&
    (!filters.condition || l.condition === filters.condition) &&
    (filters.min === undefined || priceOf(l) >= filters.min) &&
    (filters.max === undefined || priceOf(l) <= filters.max) &&
    (filters.sort !== "ending" || l.auction));
  rows.sort((a, b) => {
    if (filters.sort === "price_asc") return priceOf(a) - priceOf(b);
    if (filters.sort === "price_desc") return priceOf(b) - priceOf(a);
    if (filters.sort === "ending") return a.auction!.endsAt.localeCompare(b.auction!.endsAt);
    return (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "");
  });
  const start = Number(filters.cursor ?? 0) || 0;
  const end = start + PAGE_SIZE;
  return { items: rows.slice(start, end).map(toCard), nextCursor: end < rows.length ? String(end) : null };
}

/** Live auctions, soonest to end first. */
export async function getEndingSoon(limit: number): Promise<ListingCard[]> {
  return (await searchListings({ sort: "ending" })).items.slice(0, limit);
}

export async function getListing(id: string): Promise<ListingDetail | null> {
  const s = db();
  const l = s.listings.find((x) => x.id === id);
  if (!l || l.status === "removed" || (l.status === "draft" && l.sellerId !== ME)) return null;
  const isMine = l.sellerId === ME;
  return {
    ...toCard(l), description: l.description, photos: l.photos, handoffLocation: l.handoffLocation, publishedAt: l.publishedAt,
    seller: s.people.find((p) => p.id === l.sellerId)!, isMine, auction: toAuction(l),
    offers: s.offers.filter((o) => o.listing.id === id && (isMine || o.buyer.id === ME)),
    dealId: s.deals.find((d) => d.listing.id === id)?.id ?? null,
  };
}

/** The seller's own listing for the edit form. Null when it is not theirs or can no longer be edited. */
export async function getEditableListing(id: string): Promise<EditableListing | null> {
  const l = db().listings.find((x) => x.id === id && x.sellerId === ME);
  if (!l || !["draft", "published"].includes(l.status) || l.auction?.bidCount) return null;
  return {
    id: l.id, status: l.status, title: l.title, description: l.description, category: l.category, condition: l.condition,
    format: l.format, price: l.price, acceptsOffers: l.acceptsOffers, handoffLocation: l.handoffLocation, photos: l.photos,
    auction: l.auction && { startPrice: l.auction.startPrice, increment: l.auction.increment, reservePrice: l.auction.reservePrice, buyNowPrice: l.auction.buyNowPrice, durationHours: l.auction.durationHours },
    termsLocked: l.format === "auction" && l.status === "published",
  };
}

export async function getSaved(): Promise<ListingCard[]> {
  const s = db();
  return s.listings.filter((l) => s.saved.has(l.id)).map(toCard);
}

export async function getActivity(): Promise<Activity> {
  const s = db();
  return {
    deals: s.deals, offers: s.offers,
    bids: s.listings.filter((l) => l.auction?.myMax != null).map((l) => ({ listing: toCard(l), maximum: l.auction!.myMax!, leading: l.auction!.leaderId === ME })),
    listings: s.listings.filter((l) => l.sellerId === ME && l.status !== "removed").map(toCard),
  };
}

export async function getConversations(): Promise<ConversationSummary[]> {
  return db().conversations.map(({ messages, ...c }) => {
    const last = messages.at(-1);
    return { ...c, lastMessage: last ? { body: last.body, sentAt: last.sentAt, mine: last.senderId === ME } : null };
  }).sort((a, b) => (b.lastMessage?.sentAt ?? "").localeCompare(a.lastMessage?.sentAt ?? ""));
}

export async function getConversation(id: string): Promise<Conversation | null> {
  const found = db().conversations.find((c) => c.id === id);
  if (!found) return null;
  const { unread: _unread, ...conversation } = found;
  return conversation;
}

export async function getProfile(id: string): Promise<Profile | null> {
  const s = db();
  const p = s.people.find((x) => x.id === id);
  if (!p) return null;
  return {
    ...p, bio: s.bios[id] || null, isMe: id === ME, blockedByMe: s.blocked.has(id),
    listings: s.listings.filter((l) => l.sellerId === id && l.status === "published").map(toCard),
    reviews: s.reviews.filter((r) => r.subjectId === id),
  };
}

export async function getNotifications(): Promise<Notification[]> {
  return db().notifications;
}
