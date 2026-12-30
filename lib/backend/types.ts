/**
 * The contract between the database functions and the rest of the app.
 * Amounts are rupees as numbers. Dates are ISO 8601 strings in UTC.
 */

export type ListingFormat = "fixed_price" | "auction";
export type ListingStatus = "draft" | "published" | "reserved" | "sold" | "expired" | "removed";
export type ItemCondition = "new" | "like_new" | "good" | "fair" | "poor";
export type OfferStatus = "pending" | "countered" | "accepted" | "declined" | "withdrawn" | "expired";
export type DealStatus = "pending_handoff" | "completed" | "cancelled" | "disputed";
export type DealSource = "fixed_price" | "offer" | "auction" | "buy_now";

export type ErrorCode =
  | "not_signed_in" // no session, or the account is suspended or banned
  | "not_found" // missing, or not visible to this person
  | "not_allowed" // visible, but not theirs to change
  | "invalid_input"
  | "conflict" // the item changed state: sold, ended, already answered
  | "bid_too_low"
  | "blocked" // one of the two people blocked the other
  | "rate_limited"
  | "unavailable"; // network or server failure; safe to retry a read

export type BackendError = { code: ErrorCode; message: string };
export type Result<T> = { ok: true; data: T } | { ok: false; error: BackendError };

/** Pass `nextCursor` back unchanged for the next page. Null means the last page. */
export type Page<T> = { items: T[]; nextCursor: string | null };

export type Category = { id: string; name: string; slug: string };

export type Person = {
  id: string;
  displayName: string;
  /** A photo key from `reservePhotoUpload`, like `ListingImage.storagePath`. */
  avatarPath: string | null;
  averageRating: number | null;
  ratingCount: number;
  completedSales: number;
};

export type Profile = Person & { bio: string | null; joinedAt: string };

export type Me = Profile & {
  role: "student" | "admin";
  institution: { id: string; name: string };
  unreadNotifications: number;
  unreadConversations: number;
};

export type ListingImage = {
  /** R2 object key: `<institution_id>/<seller_id>/<uuid>.webp` or `.jpg`. */
  storagePath: string;
  altText: string;
  width: number;
  height: number;
};

/** What the photo service signs an upload for. The database picks the key. */
export type PhotoUpload = { storagePath: string; contentType: string; byteSize: number };

/** Never contains the reserve amount or another bidder's maximum. */
export type AuctionState = {
  startPrice: number;
  bidIncrement: number;
  currentPrice: number;
  /** For the leader, the lowest new maximum they can set. */
  minimumNextBid: number;
  bidCount: number;
  hasReserve: boolean;
  reserveMet: boolean;
  /** Null when there is none, or once the first bid is in. */
  buyNowPrice: number | null;
  startsAt: string;
  endsAt: string;
  isFinalized: boolean;
  /** About the signed-in person only. */
  isLeading: boolean;
  myMaximum: number | null;
};

export type ListingCard = {
  id: string;
  title: string;
  format: ListingFormat;
  status: ListingStatus;
  condition: ItemCondition;
  /** The fixed price, or the auction's current price. */
  price: number;
  acceptsOffers: boolean;
  category: Category | null;
  coverImage: ListingImage | null;
  seller: Person;
  auction: AuctionState | null;
  isFavorite: boolean;
  isMine: boolean;
  publishedAt: string | null;
  createdAt: string;
};

export type Listing = ListingCard & {
  description: string;
  handoffLocation: string | null;
  images: ListingImage[];
  favoriteCount: number;
  sellerJoinedAt: string;
  /** The current deal, if the signed-in person is its buyer or seller. */
  dealId: string | null;
};

export type ListingSort = "newest" | "price_asc" | "price_desc" | "ending_soon";

export type ListingSearch = {
  text?: string;
  categorySlug?: string;
  format?: ListingFormat;
  conditions?: ItemCondition[];
  minPrice?: number;
  maxPrice?: number;
  /** `ending_soon` returns auctions only. Default `newest`. */
  sort?: ListingSort;
  cursor?: string | null;
  /** 1 to 48, default 24. */
  limit?: number;
};

export type AuctionInput = {
  startPrice: number;
  bidIncrement: number;
  reservePrice?: number | null;
  buyNowPrice?: number | null;
  /** 1 to 336 (14 days). The clock starts when the listing is published. */
  durationHours: number;
};

type ListingBasics = {
  title: string;
  description: string;
  condition: ItemCondition;
  categoryId: string;
  handoffLocation?: string | null;
};

/** Creates a draft. Add photos with `setListingImages`, then call `publishListing`. */
export type NewListing = ListingBasics &
  (
    | { format: "fixed_price"; price: number; acceptsOffers?: boolean }
    | { format: "auction"; auction: AuctionInput }
  );

/** `price` and `acceptsOffers` apply to fixed-price listings, `auction` to unpublished auctions. */
export type ListingChanges = Partial<ListingBasics> & {
  price?: number;
  acceptsOffers?: boolean;
  auction?: AuctionInput;
};

export type ListingSummary = {
  id: string;
  title: string;
  status: ListingStatus;
  category: Category | null;
  coverImage: ListingImage | null;
};

export type Offer = {
  id: string;
  listing: ListingSummary;
  buyer: Person;
  seller: Person;
  amount: number;
  status: OfferStatus;
  /** True when the signed-in person made it, so they can withdraw it. */
  isMine: boolean;
  /** True when it waits for the signed-in person's answer. */
  needsMyAnswer: boolean;
  parentOfferId: string | null;
  expiresAt: string;
  createdAt: string;
};

export type OfferAnswer = { action: "accept" } | { action: "decline" } | { action: "counter"; amount: number };

export type Review = {
  id: string;
  rating: number;
  comment: string | null;
  author: Person;
  createdAt: string;
};

export type Deal = {
  id: string;
  listing: ListingSummary;
  buyer: Person;
  seller: Person;
  myRole: "buyer" | "seller";
  source: DealSource;
  agreedPrice: number;
  status: DealStatus;
  handoffDueAt: string;
  iConfirmed: boolean;
  theyConfirmed: boolean;
  canCancel: boolean;
  canReview: boolean;
  iReviewed: boolean;
  cancellationReason: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type Conversation = {
  id: string;
  listing: ListingSummary;
  otherPerson: Person;
  lastMessage: { body: string; isMine: boolean; createdAt: string } | null;
  unreadCount: number;
  /** When the other person last read the conversation. */
  otherReadAt: string | null;
  /** False once either person has blocked the other. */
  canSend: boolean;
  updatedAt: string;
};

export type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
};

export type NotificationKind =
  | "outbid"
  | "auction_won"
  | "auction_sold"
  | "auction_unsold"
  | "offer_received"
  | "offer_countered"
  | "offer_accepted"
  | "offer_declined"
  | "listing_bought"
  | "listing_removed"
  | "handoff_confirmed"
  | "deal_completed"
  | "deal_cancelled"
  | "review_received";

export type Notification = {
  id: string;
  kind: NotificationKind;
  listing: { id: string; title: string } | null;
  dealId: string | null;
  offerId: string | null;
  amount: number | null;
  isRead: boolean;
  createdAt: string;
};

export type ReportTarget = { listingId: string } | { userId: string } | { dealId: string };
export type ReportReason = "prohibited_item" | "scam" | "harassment" | "no_show" | "misleading" | "other";
export type ReportStatus = "open" | "resolved" | "dismissed";

/** Admins only. */
export type Report = {
  id: string;
  reason: ReportReason;
  /** Null when there are none, or when the report is about the admin asking. */
  details: string | null;
  status: ReportStatus;
  /** Null when the report is about the admin asking. */
  reporter: Person | null;
  listing: ListingSummary | null;
  person: Person | null;
  dealId: string | null;
  createdAt: string;
};

export type ReportDecision =
  | "dismiss"
  | "remove_listing"
  | "suspend_person"
  | "complete_deal"
  | "cancel_deal";

/**
 * Private Realtime Broadcast channels, sent by database triggers. Subscribe
 * with `supabase.channel(topic, { config: { private: true } })`.
 */
export const topics = {
  listing: (listingId: string) => `listing:${listingId}`,
  conversation: (conversationId: string) => `conversation:${conversationId}`,
  user: (userId: string) => `user:${userId}`,
};

/** Event names and payloads, by topic. */
export type LiveEvents = {
  listing: {
    /** `minimumNextBid` is the public one, for people who are not leading. */
    auction_updated: Pick<
      AuctionState,
      "currentPrice" | "minimumNextBid" | "bidCount" | "reserveMet" | "buyNowPrice" | "endsAt" | "isFinalized"
    >;
    listing_updated: { status: ListingStatus };
  };
  conversation: {
    message_created: Message;
    conversation_read: { readerId: string; readAt: string };
  };
  user: {
    notification_created: Notification;
    /** Sent to the recipient, for inbox badges. */
    message_received: { conversationId: string };
  };
};
