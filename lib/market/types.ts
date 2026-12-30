/**
 * View models for the screens. Components render these and nothing else, so the
 * database can change shape without touching the interface.
 *
 * Amounts are whole or fractional rupees as numbers. Dates are ISO 8601 strings.
 */

export type ListingFormat = "fixed_price" | "auction";
export type ListingStatus = "draft" | "published" | "reserved" | "sold" | "expired" | "removed";
export type ItemCondition = "new" | "like_new" | "good" | "fair" | "poor";
export type OfferStatus = "pending" | "countered" | "accepted" | "declined" | "withdrawn" | "expired";
export type DealStatus = "pending_handoff" | "completed" | "cancelled" | "disputed";

export type Category = { slug: string; name: string };

export type Photo = {
  /** Storage key, sent back unchanged when a listing is saved. */
  path: string;
  url: string;
  alt: string;
  width: number;
  height: number;
};

export type Person = {
  id: string;
  name: string;
  avatarUrl: string | null;
};

export type Viewer = Person & {
  email: string;
  campus: string;
  unreadMessages: number;
  unreadNotifications: number;
  isAdmin: boolean;
};

export type AuctionSummary = {
  currentPrice: number;
  bidCount: number;
  endsAt: string;
};

export type ListingCard = {
  id: string;
  title: string;
  format: ListingFormat;
  status: ListingStatus;
  /** Asking price. Null for auctions, which use `auction.currentPrice`. */
  price: number | null;
  acceptsOffers: boolean;
  condition: ItemCondition;
  category: Category;
  photo: Photo | null;
  auction: AuctionSummary | null;
  saved: boolean;
};

export type AuctionState = AuctionSummary & {
  startPrice: number;
  minimumBid: number;
  increment: number;
  /** Null once the first bid is in. */
  buyNowPrice: number | null;
  /** Whether a reserve exists and is met. The reserve amount is never sent. */
  reserve: "none" | "not_met" | "met";
  startsAt: string;
  ended: boolean;
  /** The signed-in student's own position. */
  mine: { leading: boolean; maximum: number } | null;
};

export type Offer = {
  id: string;
  listing: { id: string; title: string };
  buyer: Person;
  amount: number;
  status: OfferStatus;
  /** Who made this offer. A counter-offer comes from the seller. */
  from: "buyer" | "seller";
  expiresAt: string;
  createdAt: string;
};

export type SellerSummary = Person & {
  rating: number | null;
  ratingCount: number;
  completedSales: number;
  joinedAt: string;
};

export type ListingDetail = Omit<ListingCard, "auction"> & {
  description: string;
  photos: Photo[];
  handoffLocation: string | null;
  publishedAt: string | null;
  seller: SellerSummary;
  isMine: boolean;
  auction: AuctionState | null;
  /** Buyer: their own offers. Seller: every offer on the listing. */
  offers: Offer[];
  /** Set once the item is agreed and the signed-in student is part of it. */
  dealId: string | null;
};

export type ListingSort = "newest" | "ending" | "price_asc" | "price_desc";

export type ListingFilters = {
  q?: string;
  category?: string;
  format?: ListingFormat;
  condition?: ItemCondition;
  min?: number;
  max?: number;
  sort?: ListingSort;
  cursor?: string;
};

export type Page<T> = { items: T[]; nextCursor: string | null };

export type Deal = {
  id: string;
  listing: { id: string; title: string; photo: Photo | null; category: Category };
  role: "buyer" | "seller";
  other: Person;
  price: number;
  status: DealStatus;
  dueAt: string;
  confirmedByMe: boolean;
  confirmedByOther: boolean;
  reviewedByMe: boolean;
};

export type MyBid = {
  listing: ListingCard;
  maximum: number;
  leading: boolean;
};

export type Activity = {
  deals: Deal[];
  offers: Offer[];
  bids: MyBid[];
  /** The signed-in student's own listings, including drafts. */
  listings: ListingCard[];
};

export type Message = {
  id: string;
  senderId: string;
  body: string;
  sentAt: string;
};

export type ConversationSummary = {
  id: string;
  other: Person;
  listing: { id: string; title: string; photo: Photo | null; category: Category; status: ListingStatus };
  lastMessage: { body: string; sentAt: string; mine: boolean } | null;
  unread: number;
};

export type Conversation = Omit<ConversationSummary, "lastMessage" | "unread"> & {
  messages: Message[];
};

export type Review = {
  id: string;
  author: Person;
  rating: number;
  body: string | null;
  createdAt: string;
};

export type Profile = SellerSummary & {
  bio: string | null;
  isMe: boolean;
  blockedByMe: boolean;
  listings: ListingCard[];
  reviews: Review[];
};

export type Notification = {
  id: string;
  text: string;
  href: string;
  read: boolean;
  createdAt: string;
};

export type ActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type AuctionInput = {
  startPrice: number;
  increment: number;
  reservePrice: number | null;
  buyNowPrice: number | null;
  /** The auction starts when it is published. */
  durationHours: number;
};

export type ListingInput = {
  /** Present when editing. */
  id?: string;
  /** Saves a draft when false. */
  publish: boolean;
  title: string;
  description: string;
  category: string;
  condition: ItemCondition;
  format: ListingFormat;
  price: number | null;
  acceptsOffers: boolean;
  handoffLocation: string | null;
  auction: AuctionInput | null;
  photos: Photo[];
};

/** What the edit form needs, including the seller's own private auction terms. */
export type EditableListing = Omit<ListingInput, "publish" | "id"> & {
  id: string;
  status: ListingStatus;
  /** Auction terms are fixed once the auction is live. */
  termsLocked: boolean;
};

export type ReportReason = "prohibited" | "misleading" | "scam" | "harassment" | "no_show" | "other";
export type ReportStatus = "open" | "resolved" | "dismissed";
export type ReportDecision = "dismiss" | "remove_listing" | "suspend_person" | "complete_deal" | "cancel_deal";

/** A report as an admin sees it. */
export type Report = {
  id: string;
  about: "listing" | "person" | "deal";
  status: ReportStatus;
  createdAt: string;
  reason: ReportReason;
  listing: { id: string; title: string; photo: Photo | null; category: Category; status: ListingStatus } | null;
  /** The student the report is about. */
  person: Person | null;
  /** Null when the report is about the admin reading it, and so are the details. */
  reporter: Person | null;
  details: string | null;
  /** Set when this admin can't decide it, because they sent it or it is about them. */
  myPart: "reporter" | "reported" | null;
  /** What this admin can decide. Empty when the report is closed or involves them. */
  decisions: ReportDecision[];
};
