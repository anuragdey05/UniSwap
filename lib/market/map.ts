import type * as B from "@/lib/backend/types";
import type {
  AuctionState, Category, ConversationSummary, Deal, ListingCard, Message, Notification, Offer,
  Person, Photo, Report, ReportDecision, Review, SellerSummary,
} from "./types";

// Turns what the database returns into what the screens show.

/** Turns a storage key into a link the signed-in student can open. */
export type SignPhoto = (path: string) => Promise<string>;

const OTHER: Category = { slug: "other", name: "Other" };

export const toCategory = (c: B.Category | null): Category => (c ? { slug: c.slug, name: c.name } : OTHER);

export const toPerson = async (p: B.Person, sign: SignPhoto): Promise<Person> => ({
  id: p.id,
  name: p.displayName,
  avatarUrl: p.avatarPath && await sign(p.avatarPath),
});

export const toSeller = async (p: B.Person, joinedAt: string, sign: SignPhoto): Promise<SellerSummary> => ({
  ...await toPerson(p, sign),
  rating: p.averageRating,
  ratingCount: p.ratingCount,
  completedSales: p.completedSales,
  joinedAt,
});

export async function toPhoto(image: B.ListingImage, sign: SignPhoto): Promise<Photo> {
  return {
    path: image.storagePath,
    url: await sign(image.storagePath),
    alt: image.altText,
    width: image.width,
    height: image.height,
  };
}

const maybePhoto = (image: B.ListingImage | null, sign: SignPhoto) => (image ? toPhoto(image, sign) : null);

export async function toCard(l: B.ListingCard, sign: SignPhoto): Promise<ListingCard> {
  return {
    id: l.id,
    title: l.title,
    format: l.format,
    status: l.status,
    price: l.format === "auction" ? null : l.price,
    acceptsOffers: l.acceptsOffers,
    condition: l.condition,
    category: toCategory(l.category),
    photo: await maybePhoto(l.coverImage, sign),
    auction: l.auction && {
      currentPrice: l.auction.currentPrice,
      bidCount: l.auction.bidCount,
      endsAt: l.auction.endsAt,
    },
    saved: l.isFavorite,
  };
}

export function toAuction(a: B.AuctionState, now = Date.now()): AuctionState {
  return {
    currentPrice: a.currentPrice,
    bidCount: a.bidCount,
    endsAt: a.endsAt,
    startsAt: a.startsAt,
    startPrice: a.startPrice,
    minimumBid: a.minimumNextBid,
    increment: a.bidIncrement,
    buyNowPrice: a.buyNowPrice,
    reserve: a.hasReserve ? (a.reserveMet ? "met" : "not_met") : "none",
    ended: a.isFinalized || Date.parse(a.endsAt) <= now,
    mine: a.myMaximum === null ? null : { leading: a.isLeading, maximum: a.myMaximum },
  };
}

/** Takes the server's copy, unless a live bid overtook it while it was on its way. */
export function newerAuction(current: AuctionState, fromServer: AuctionState): AuctionState {
  return fromServer.bidCount < current.bidCount ? current : fromServer;
}

/** Applies a live price change. It is public, so it says nothing about who leads. */
export function applyAuctionUpdate(
  state: AuctionState,
  update: B.LiveEvents["listing"]["auction_updated"],
  now = Date.now(),
): AuctionState {
  // Events can arrive late or twice. The bid count only ever goes up.
  if (update.bidCount < state.bidCount) return state;
  // At an equal maximum the earlier bid keeps the lead, so only a higher price loses it.
  const passed = state.mine !== null && update.currentPrice > state.mine.maximum;
  const leading = state.mine?.leading && !passed;
  return {
    ...state,
    currentPrice: update.currentPrice,
    // The update carries the minimum for everyone else. A leader has their own.
    minimumBid: leading ? state.minimumBid : update.minimumNextBid,
    bidCount: update.bidCount,
    buyNowPrice: update.buyNowPrice,
    endsAt: update.endsAt,
    reserve: state.reserve === "none" ? "none" : update.reserveMet ? "met" : "not_met",
    ended: update.isFinalized || Date.parse(update.endsAt) <= now,
    mine: passed && state.mine ? { ...state.mine, leading: false } : state.mine,
  };
}

export async function toOffer(o: B.Offer, viewerId: string, sign: SignPhoto): Promise<Offer> {
  const viewerIsBuyer = o.buyer.id === viewerId;
  return {
    id: o.id,
    listing: { id: o.listing.id, title: o.listing.title },
    buyer: await toPerson(o.buyer, sign),
    amount: o.amount,
    status: o.status,
    from: o.isMine === viewerIsBuyer ? "buyer" : "seller",
    expiresAt: o.expiresAt,
    createdAt: o.createdAt,
  };
}

export async function toDeal(d: B.Deal, sign: SignPhoto): Promise<Deal> {
  return {
    id: d.id,
    listing: {
      id: d.listing.id,
      title: d.listing.title,
      photo: await maybePhoto(d.listing.coverImage, sign),
      category: toCategory(d.listing.category),
    },
    role: d.myRole,
    other: await toPerson(d.myRole === "buyer" ? d.seller : d.buyer, sign),
    price: d.agreedPrice,
    status: d.status,
    dueAt: d.handoffDueAt,
    confirmedByMe: d.iConfirmed,
    confirmedByOther: d.theyConfirmed,
    reviewedByMe: d.iReviewed,
  };
}

export const toMessage = (m: B.Message): Message => ({
  id: m.id, senderId: m.senderId, body: m.body, sentAt: m.createdAt,
});

export async function toConversation(c: B.Conversation, sign: SignPhoto): Promise<ConversationSummary> {
  return {
    id: c.id,
    other: await toPerson(c.otherPerson, sign),
    listing: {
      id: c.listing.id,
      title: c.listing.title,
      status: c.listing.status,
      photo: await maybePhoto(c.listing.coverImage, sign),
      category: toCategory(c.listing.category),
    },
    lastMessage: c.lastMessage && {
      body: c.lastMessage.body, sentAt: c.lastMessage.createdAt, mine: c.lastMessage.isMine,
    },
    unread: c.unreadCount,
  };
}

export const toReview = async (r: B.Review, sign: SignPhoto): Promise<Review> => ({
  id: r.id, author: await toPerson(r.author, sign), rating: r.rating, body: r.comment, createdAt: r.createdAt,
});

/** What an admin can decide. The database checks each decision again. */
function reportDecisions(r: B.Report): ReportDecision[] {
  if (r.status !== "open") return [];
  const decisions: ReportDecision[] = [];
  // An item stays reserved for as long as its deal is undecided.
  if (r.dealId && r.listing?.status === "reserved") decisions.push("complete_deal", "cancel_deal");
  if (r.listing && ["published", "expired"].includes(r.listing.status)) decisions.push("remove_listing");
  if (r.person) decisions.push("suspend_person");
  return [...decisions, "dismiss"];
}

export async function toReport(r: B.Report, viewerId: string, sign: SignPhoto): Promise<Report> {
  const myPart = r.person?.id === viewerId ? "reported" : r.reporter?.id === viewerId ? "reporter" : null;
  // An admin who is reported must not learn who reported them. The database leaves it out too.
  const hidden = myPart === "reported";
  return {
    id: r.id,
    about: r.dealId ? "deal" : r.listing ? "listing" : "person",
    status: r.status,
    createdAt: r.createdAt,
    reason: r.reason === "prohibited_item" ? "prohibited" : r.reason,
    listing: r.listing && {
      id: r.listing.id,
      title: r.listing.title,
      status: r.listing.status,
      photo: await maybePhoto(r.listing.coverImage, sign),
      category: toCategory(r.listing.category),
    },
    person: r.person && await toPerson(r.person, sign),
    reporter: hidden || !r.reporter ? null : await toPerson(r.reporter, sign),
    details: hidden ? null : r.details,
    myPart,
    decisions: myPart ? [] : reportDecisions(r),
  };
}

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });

function notificationText(n: B.Notification) {
  const item = n.listing?.title ?? "an item";
  const amount = n.amount === null ? null : rupees.format(n.amount);
  const at = amount ? ` for ${amount}` : "";
  switch (n.kind) {
    case "outbid": return `You were outbid on ${item}.${amount ? ` The price is now ${amount}.` : ""}`;
    case "auction_won": return `You won ${item}${at}. Arrange the handoff.`;
    case "auction_sold": return `Your auction for ${item} ended${amount ? ` at ${amount}` : ""}. Arrange the handoff.`;
    case "auction_unsold": return `Your auction for ${item} ended without a sale.`;
    case "offer_received": return `You have an offer${amount ? ` of ${amount}` : ""} on ${item}.`;
    case "offer_countered": return `You have a counter-offer${amount ? ` of ${amount}` : ""} on ${item}.`;
    case "offer_accepted": return `Your offer on ${item} was accepted. Arrange the handoff.`;
    case "offer_declined": return `Your offer on ${item} was declined.`;
    case "listing_bought": return `${item} was bought${at}. Arrange the handoff.`;
    case "listing_removed": return `${item} was taken down.`;
    case "handoff_confirmed": return `The other person confirmed the handoff of ${item}.`;
    case "deal_completed": return `The deal for ${item} is complete. Leave a review.`;
    case "deal_cancelled": return `The deal for ${item} was cancelled.`;
    case "review_received": return `You received a review for ${item}.`;
  }
}

export function toNotification(n: B.Notification): Notification {
  const toItem = n.kind === "outbid" || n.kind === "auction_unsold" || (n.kind.startsWith("offer_") && n.kind !== "offer_accepted");
  return {
    id: n.id,
    text: notificationText(n),
    href: toItem && n.listing ? `/listings/${n.listing.id}` : "/activity",
    read: n.isRead,
    createdAt: n.createdAt,
  };
}
