import type {
  AuctionInput, AuctionState, BackendError, Category, Conversation, Deal, ErrorCode, Listing, ListingCard,
  ListingChanges, ListingImage, ListingSearch, ListingStatus, Me, Message, NewListing, Notification,
  Offer, OfferAnswer, Page, Person, PhotoUpload, Profile, Report, ReportDecision, ReportReason,
  ReportStatus, ReportTarget, Result, Review,
} from "./types.ts";

/** The part of a Supabase client this module uses. Any server or browser client fits. */
export type RpcClient = {
  rpc(
    name: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{
    data: unknown;
    error: { code?: string; hint?: string | null; message: string } | null;
  }>;
};

type PageOptions = { cursor?: string | null; limit?: number };

/** Codes the database raises on purpose; their messages are written for people. */
const raisedCodes: ReadonlySet<string> = new Set<ErrorCode>([
  "not_signed_in", "not_found", "not_allowed", "invalid_input", "conflict",
  "bid_too_low", "blocked", "rate_limited",
]);

const unavailable: BackendError = {
  code: "unavailable",
  message: "Something went wrong. Please try again.",
};

function toBackendError(error: { code?: string; hint?: string | null; message: string }): BackendError {
  if (error.hint && raisedCodes.has(error.hint)) {
    return { code: error.hint as ErrorCode, message: error.message };
  }
  if (error.code === "42501") return { code: "not_signed_in", message: "Please sign in again." };
  // Class 22 is bad data (such as a malformed id); class 23 is a broken table rule.
  if (/^2[23]/.test(error.code ?? "")) {
    return { code: "invalid_input", message: "Please check what you entered." };
  }
  return unavailable;
}

/**
 * Typed access to the database functions, acting as the person signed in to
 * `client`. Methods never throw: check `result.ok`.
 */
export function createBackend(client: RpcClient) {
  async function call<T>(name: string, args?: Record<string, unknown>): Promise<Result<T>> {
    try {
      const { data, error } = await client.rpc(name, args);
      return error ? { ok: false, error: toBackendError(error) } : { ok: true, data: data as T };
    } catch {
      return { ok: false, error: unavailable };
    }
  }

  const page = ({ cursor = null, limit = 24 }: PageOptions) => ({ p_cursor: cursor, p_limit: limit });

  return {
    // People
    getMe: () => call<Me>("get_me"),
    getProfile: (userId: string) => call<Profile>("get_profile", { p_user_id: userId }),
    updateProfile: (changes: { displayName?: string; bio?: string | null; avatarPath?: string | null }) =>
      call<Me>("update_my_profile", { p_changes: changes }),
    listReviews: (userId: string, options: PageOptions = {}) =>
      call<Page<Review>>("list_reviews", { p_user_id: userId, ...page(options) }),
    setBlocked: (userId: string, blocked: boolean) =>
      call<null>("set_blocked", { p_user_id: userId, p_blocked: blocked }),
    listBlocked: () => call<Person[]>("list_blocked"),

    // Listings
    listCategories: () => call<Category[]>("list_categories"),
    searchListings: ({ cursor, limit, ...filters }: ListingSearch = {}) =>
      call<Page<ListingCard>>("search_listings", { p_filters: filters, ...page({ cursor, limit }) }),
    getListing: (listingId: string) => call<Listing>("get_listing", { p_listing_id: listingId }),
    /** Without a status, returns all of them, drafts included. */
    listMyListings: ({ status, ...options }: PageOptions & { status?: ListingStatus } = {}) =>
      call<Page<ListingCard>>("list_my_listings", { p_status: status ?? null, ...page(options) }),
    /** Published, reserved and sold listings of one person. */
    listPersonListings: (userId: string, options: PageOptions = {}) =>
      call<Page<ListingCard>>("list_person_listings", { p_user_id: userId, ...page(options) }),
    createListing: (listing: NewListing) => call<Listing>("create_listing", { p_listing: listing }),
    updateListing: (listingId: string, changes: ListingChanges) =>
      call<Listing>("update_listing", { p_listing_id: listingId, p_changes: changes }),
    /** Records an upload and returns its key. At most 2 MB each and 60 a day. */
    reservePhotoUpload: (contentType: "image/webp" | "image/jpeg", byteSize: number) =>
      call<PhotoUpload>("reserve_photo_upload", { p_content_type: contentType, p_byte_size: byteSize }),
    /** The seller's own auction settings, reserve included, for the edit form. */
    getMyAuctionTerms: (listingId: string) =>
      call<Required<AuctionInput>>("get_my_auction_terms", { p_listing_id: listingId }),
    /** Replaces all photos, in order, at most five. The first is the cover. */
    setListingImages: (listingId: string, images: ListingImage[]) =>
      call<Listing>("set_listing_images", { p_listing_id: listingId, p_images: images }),
    publishListing: (listingId: string) => call<Listing>("publish_listing", { p_listing_id: listingId }),
    /** Deletes a draft, or takes a published listing down. */
    removeListing: (listingId: string) => call<null>("remove_listing", { p_listing_id: listingId }),
    setFavorite: (listingId: string, favorite: boolean) =>
      call<null>("set_favorite", { p_listing_id: listingId, p_favorite: favorite }),
    listFavorites: (options: PageOptions = {}) => call<Page<ListingCard>>("list_favorites", page(options)),

    // Auctions
    /** Bids up to `maximumAmount`; the price rises only as far as it needs to. */
    placeBid: (listingId: string, maximumAmount: number) =>
      call<AuctionState>("place_bid", { p_listing_id: listingId, p_maximum_amount: maximumAmount }),
    /** Auctions the signed-in person has bid on. */
    listMyBids: (options: PageOptions = {}) => call<Page<ListingCard>>("list_my_bids", page(options)),

    // Offers and deals
    /**
     * Fixed-price listings at their price, or an auction's buy-now price.
     * `rate_limited` after 10 a day, or while the buyer has 5 open deals.
     */
    buyNow: (listingId: string) => call<Deal>("buy_now", { p_listing_id: listingId }),
    makeOffer: (listingId: string, amount: number) =>
      call<Offer>("make_offer", { p_listing_id: listingId, p_amount: amount }),
    /** Accepting reserves the listing and creates a deal. */
    answerOffer: (offerId: string, answer: OfferAnswer) =>
      call<Offer>("answer_offer", {
        p_offer_id: offerId,
        p_action: answer.action,
        p_amount: answer.action === "counter" ? answer.amount : null,
      }),
    withdrawOffer: (offerId: string) => call<Offer>("withdraw_offer", { p_offer_id: offerId }),
    /** Newest first, for one listing if `listingId` is given. */
    listOffers: (role: "buyer" | "seller", { listingId, ...options }: PageOptions & { listingId?: string } = {}) =>
      call<Page<Offer>>("list_offers", { p_role: role, p_listing_id: listingId ?? null, ...page(options) }),
    listDeals: (options: PageOptions = {}) => call<Page<Deal>>("list_deals", page(options)),
    getDeal: (dealId: string) => call<Deal>("get_deal", { p_deal_id: dealId }),
    /** The deal completes once both people confirm. */
    confirmHandoff: (dealId: string) => call<Deal>("confirm_handoff", { p_deal_id: dealId }),
    cancelDeal: (dealId: string, reason: string) =>
      call<Deal>("cancel_deal", { p_deal_id: dealId, p_reason: reason }),
    submitReview: (dealId: string, rating: number, comment: string | null = null) =>
      call<Review>("submit_review", { p_deal_id: dealId, p_rating: rating, p_comment: comment }),

    // Chat
    /**
     * Returns the existing conversation if there is one. Buyers leave out
     * `buyerId`; sellers name a buyer who made an offer, a bid or a deal.
     */
    startConversation: (listingId: string, buyerId: string | null = null) =>
      call<Conversation>("start_conversation", { p_listing_id: listingId, p_buyer_id: buyerId }),
    getConversation: (conversationId: string) =>
      call<Conversation>("get_conversation", { p_conversation_id: conversationId }),
    listConversations: (options: PageOptions = {}) =>
      call<Page<Conversation>>("list_conversations", page(options)),
    /** Newest first. */
    listMessages: (conversationId: string, options: PageOptions = {}) =>
      call<Page<Message>>("list_messages", { p_conversation_id: conversationId, ...page(options) }),
    sendMessage: (conversationId: string, body: string) =>
      call<Message>("send_message", { p_conversation_id: conversationId, p_body: body }),
    markConversationRead: (conversationId: string) =>
      call<null>("mark_conversation_read", { p_conversation_id: conversationId }),

    // Notifications
    listNotifications: (options: PageOptions = {}) =>
      call<Page<Notification>>("list_notifications", page(options)),
    /** Without ids, marks all of them. */
    markNotificationsRead: (notificationIds: string[] | null = null) =>
      call<null>("mark_notifications_read", { p_ids: notificationIds }),

    // Safety
    /** Reporting a deal marks it disputed until an admin decides. */
    submitReport: (target: ReportTarget, reason: ReportReason, details: string | null = null) =>
      call<null>("submit_report", { p_target: target, p_reason: reason, p_details: details }),
    /** Admins only. */
    listReports: ({ status = "open", ...options }: PageOptions & { status?: ReportStatus } = {}) =>
      call<Page<Report>>("list_reports", { p_status: status, ...page(options) }),
    /**
     * Admins only. `suspend_person` also takes down the person's listings,
     * withdraws their offers and cancels their open deals, except deals not
     * in this report where someone already confirmed the handoff.
     */
    resolveReport: (reportId: string, decision: ReportDecision) =>
      call<Report>("resolve_report", { p_report_id: reportId, p_decision: decision }),
  };
}

export type Backend = ReturnType<typeof createBackend>;
