import "server-only";
import type {
  AuctionInput, Category, Conversation, Deal, ItemCondition, ListingFormat, ListingStatus,
  Notification, Offer, Photo, Review, SellerSummary, Viewer,
} from "./types";

/**
 * In-memory marketplace so every screen can be used without a database.
 * Resets when the server restarts. Never used once real queries are connected.
 */

export type SampleListing = {
  id: string; title: string; description: string; category: string; condition: ItemCondition;
  format: ListingFormat; status: ListingStatus; price: number | null; acceptsOffers: boolean;
  sellerId: string; handoffLocation: string | null; publishedAt: string | null; photos: Photo[];
  auction: null | (AuctionInput & {
    currentPrice: number; bidCount: number; startsAt: string; endsAt: string;
    leaderId: string | null; leaderMax: number; myMax: number | null;
  });
};

export const ME = "me";
const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

export const categories: Category[] = [
  { slug: "electronics", name: "Electronics" },
  { slug: "books", name: "Books and notes" },
  { slug: "cycles", name: "Cycles" },
  { slug: "room", name: "Room and hostel" },
  { slug: "sports", name: "Sports" },
  { slug: "fashion", name: "Fashion" },
  { slug: "other", name: "Other" },
];

function person(id: string, name: string, rating: number | null, ratingCount: number, completedSales: number): SellerSummary {
  return { id, name, avatarUrl: null, rating, ratingCount, completedSales, joinedAt: "2026-08-03T09:00:00.000Z" };
}

function build() {
  const people = [
    person(ME, "Sample Student", 4.8, 6, 5),
    person("p1", "Meera Nair", 4.9, 14, 12),
    person("p2", "Kabir Sethi", 4.6, 8, 7),
    person("p3", "Tanvi Rao", null, 0, 0),
    person("p4", "Joel Fernandes", 4.2, 5, 4),
  ];

  const camera: Photo = { path: "sample/camera.jpg", url: "/images/campus-camera.jpg", alt: "Film camera on a student desk", width: 1400, height: 1120 };

  const fixed = (
    id: string, title: string, category: string, condition: ItemCondition, price: number, sellerId: string,
    description: string, extra: Partial<SampleListing> = {},
  ): SampleListing => ({
    id, title, category, condition, price, sellerId, description, format: "fixed_price", status: "published",
    acceptsOffers: false, handoffLocation: "Library entrance", publishedAt: minutes(-60 * Number(id.slice(1)) * 5), photos: [], auction: null, ...extra,
  });

  const auction = (
    id: string, title: string, category: string, condition: ItemCondition, sellerId: string, description: string,
    terms: { start: number; now: number; bids: number; ends: number; buyNow?: number; reserve?: number; leader?: string; max?: number; myMax?: number },
    extra: Partial<SampleListing> = {},
  ): SampleListing => ({
    ...fixed(id, title, category, condition, 1, sellerId, description), format: "auction", price: null,
    auction: {
      startPrice: terms.start, increment: 50, reservePrice: terms.reserve ?? null, buyNowPrice: terms.buyNow ?? null, durationHours: 72,
      currentPrice: terms.now, bidCount: terms.bids, startsAt: minutes(-2000), endsAt: minutes(terms.ends),
      leaderId: terms.leader ?? (terms.bids ? "p2" : null), leaderMax: terms.max ?? terms.now, myMax: terms.myMax ?? null,
    }, ...extra,
  });

  const listings: SampleListing[] = [
    auction("l1", "Canon AE-1 film camera", "electronics", "good", "p1",
      "Inherited from my uncle and used for two semesters of photography club. Light meter works, shutter is accurate, and I replaced the seals in July. Comes with the 50mm lens and a strap.\n\nSmall dent on the base plate. You can test it before you pay.",
      { start: 4000, now: 6200, bids: 12, ends: 47, reserve: 6000, max: 6500, myMax: 6100 }, { photos: [camera], handoffLocation: "Photography club room" }),
    auction("l2", "Sony WH-1000XM4 headphones", "electronics", "like_new", "p2",
      "Bought last year, used mostly in the library. Battery still lasts about 28 hours. Case, cable and box included.",
      { start: 6000, now: 8500, bids: 8, ends: 138, buyNow: 12000, leader: ME, max: 9500, myMax: 9500 }),
    fixed("l3", "Engineering mathematics, full set", "books", "like_new", 1250, "p1",
      "Volumes 1 to 3 with solved papers from the last five years. No highlighting, a few pencil notes in volume 2.", { acceptsOffers: true }),
    auction("l4", "Urban Terrain 21-speed cycle", "cycles", "good", "p4",
      "Serviced in November with new brake pads. Lock and pump included. Selling because I graduate this month.",
      { start: 3500, now: 4800, bids: 3, ends: 1460, reserve: 5500, leader: "p3" }, { handoffLocation: "Hostel 6 cycle stand" }),
    fixed("l5", "Study table and chair", "room", "good", 2100, "p2",
      "Solid wood table, 90 by 60 cm, fits under the window in most hostel rooms. You will need a friend to help carry it.", { acceptsOffers: true, handoffLocation: "Hostel 3 lobby" }),
    fixed("l6", "Casio fx-991 calculator", "electronics", "good", 650, "p4",
      "Allowed in all semester exams. New battery."),
    auction("l7", "Yonex badminton racquet pair", "sports", "fair", "p3",
      "Two racquets with covers. One needs new strings, the other is ready to play.",
      { start: 500, now: 500, bids: 0, ends: 342, buyNow: 1200 }),
    fixed("l8", "Mini fridge, 45 litres", "room", "good", 4200, "p1",
      "Runs quietly and cools well. Hostel permission slip can be transferred.", { acceptsOffers: true }),
    fixed("l9", "Lab coat, size M", "fashion", "like_new", 250, "p3", "Worn for one semester of chemistry lab and washed."),
    fixed("l10", "Data structures notes, printed", "books", "new", 180, "p4", "Spiral bound, 140 pages, covers the whole syllabus."),
    fixed("l11", "Desk lamp with USB port", "room", "like_new", 480, ME, "Three brightness levels. Charges a phone from the base.", { acceptsOffers: true, handoffLocation: "Main canteen" }),
    fixed("l12", "Football boots, UK 9", "sports", "good", 900, ME, "One season of use on grass.", { status: "draft", publishedAt: null }),
    fixed("l13", "Acoustic guitar", "other", "good", 3200, "p2", "Yamaha F310 with bag and spare strings.", { status: "reserved" }),
    fixed("l14", "Electric kettle, 1.5 litres", "room", "good", 420, ME, "Boils in about four minutes.", { status: "reserved" }),
  ];

  const by = (id: string) => { const { name, avatarUrl } = people.find((p) => p.id === id)!; return { id, name, avatarUrl }; };

  const offers: Offer[] = [
    { id: "o1", listing: { id: "l11", title: "Desk lamp with USB port" }, buyer: by("p3"), amount: 400, status: "pending", from: "buyer", expiresAt: minutes(1900), createdAt: minutes(-700) },
    { id: "o2", listing: { id: "l5", title: "Study table and chair" }, buyer: by(ME), amount: 1900, status: "pending", from: "seller", expiresAt: minutes(2400), createdAt: minutes(-120) },
  ];

  const dealItem = (id: string) => { const l = listings.find((x) => x.id === id)!; return { id, title: l.title, photo: l.photos[0] ?? null, category: categories.find((c) => c.slug === l.category)! }; };
  const deals: Deal[] = [
    { id: "d1", listing: dealItem("l13"), role: "buyer", other: by("p2"), price: 3000, status: "pending_handoff", dueAt: minutes(2900), confirmedByMe: false, confirmedByOther: true, reviewedByMe: false },
    { id: "d2", listing: dealItem("l14"), role: "seller", other: by("p1"), price: 420, status: "completed", dueAt: minutes(-900), confirmedByMe: true, confirmedByOther: true, reviewedByMe: false },
  ];

  const conversations: (Conversation & { unread: number })[] = [
    { id: "c1", other: by("p2"), listing: { ...dealItem("l13"), status: "reserved" }, unread: 1, messages: [
      { id: "m1", senderId: ME, body: "Hi, is the bag the padded one?", sentAt: minutes(-300) },
      { id: "m2", senderId: "p2", body: "Yes, padded, and the zip works.", sentAt: minutes(-290) },
      { id: "m3", senderId: ME, body: "Great. Can we meet tomorrow after class?", sentAt: minutes(-60) },
      { id: "m4", senderId: "p2", body: "5 pm at the library entrance works for me.", sentAt: minutes(-12) },
    ] },
    { id: "c2", other: by("p3"), listing: { ...dealItem("l11"), status: "published" }, unread: 0, messages: [
      { id: "m5", senderId: "p3", body: "Would you take ₹400 for the lamp?", sentAt: minutes(-700) },
    ] },
  ];

  const reviews: (Review & { subjectId: string })[] = [
    { id: "r1", subjectId: "p1", author: by("p4"), rating: 5, body: "Exactly as described, and on time.", createdAt: minutes(-20000) },
    { id: "r2", subjectId: "p1", author: by("p2"), rating: 5, body: null, createdAt: minutes(-40000) },
    { id: "r3", subjectId: ME, author: by("p1"), rating: 5, body: "Quick replies and an easy handoff.", createdAt: minutes(-9000) },
  ];

  const notifications: Notification[] = [
    { id: "n1", text: "You were outbid on Canon AE-1 film camera", href: "/listings/l1", read: false, createdAt: minutes(-8) },
    { id: "n2", text: "Kabir Sethi countered your offer on Study table and chair", href: "/listings/l5", read: false, createdAt: minutes(-120) },
    { id: "n3", text: "Tanvi Rao offered ₹400 for Desk lamp with USB port", href: "/listings/l11", read: true, createdAt: minutes(-700) },
  ];

  const viewer: Viewer = { id: ME, name: "Sample Student", avatarUrl: null, email: "student@college.edu", campus: "Your College", unreadMessages: 1, unreadNotifications: 2 };
  const bios: Record<string, string> = { p1: "Final-year design student. Usually free after 4 pm.", [ME]: "" };
  return { people, listings, offers, deals, conversations, reviews, notifications, viewer, bios, saved: new Set(["l4", "l8"]), blocked: new Set<string>() };
}

const store = globalThis as typeof globalThis & { __uniswapSample?: ReturnType<typeof build> };
export const db = () => (store.__uniswapSample ??= build());
export const personOf = (id: string) => {
  const { name, avatarUrl } = db().people.find((p) => p.id === id)!;
  return { id, name, avatarUrl };
};
