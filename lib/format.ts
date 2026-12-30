import type { DealStatus, ItemCondition, ListingCard, OfferStatus, ReportReason } from "./market/types";

/** Dates are shown in campus time so the server and every phone agree. */
const TIME_ZONE = "Asia/Kolkata";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function rupees(amount: number) {
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** Reads what a person types, such as "₹1,250". Null when it isn't an amount above zero. */
export function parseRupees(text: string): number | null {
  const clean = text.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const amount = Number(clean);
  return amount > 0 && amount < 10_000_000 ? amount : null;
}

export function askingPrice(listing: Pick<ListingCard, "price" | "auction">) {
  return rupees(listing.auction?.currentPrice ?? listing.price ?? 0);
}

export function timeLeft(iso: string, now: number) {
  const left = new Date(iso).getTime() - now;
  if (left <= 0) return "Ended";
  if (left < HOUR) return `${Math.floor(left / MINUTE)}m ${String(Math.floor((left % MINUTE) / 1000)).padStart(2, "0")}s left`;
  if (left < DAY) return `${Math.floor(left / HOUR)}h ${Math.floor((left % HOUR) / MINUTE)}m left`;
  const days = Math.floor(left / DAY);
  return `${days} day${days === 1 ? "" : "s"} left`;
}

export function clock(iso: string) {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE }).format(new Date(iso));
}

export function shortDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: TIME_ZONE }).format(new Date(iso));
}

export function dateAndTime(iso: string) {
  return `${new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: TIME_ZONE }).format(new Date(iso))}, ${clock(iso)}`;
}

export function monthAndYear(iso: string) {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: TIME_ZONE }).format(new Date(iso));
}

/** The time if it was today, otherwise the date. */
export function whenShort(iso: string) {
  return shortDate(iso) === shortDate(new Date().toISOString()) ? clock(iso) : shortDate(iso);
}

export const conditionNames: Record<ItemCondition, string> = {
  new: "New", like_new: "Like new", good: "Good", fair: "Fair", poor: "Poor",
};

export const offerStatusNames: Record<OfferStatus, string> = {
  pending: "Waiting for a reply", countered: "Countered", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn", expired: "Expired",
};

export const dealStatusNames: Record<DealStatus, string> = {
  pending_handoff: "Waiting for handoff", completed: "Completed", cancelled: "Cancelled", disputed: "Under review",
};

export function bidCount(count: number) {
  return count === 0 ? "No bids yet" : count === 1 ? "1 bid" : `${count} bids`;
}

export const reportReasonNames: Record<ReportReason, string> = {
  prohibited: "The item isn't allowed", misleading: "The description is misleading", scam: "It looks like a scam",
  harassment: "Harassment or abuse", no_show: "They didn't turn up", other: "Something else",
};
