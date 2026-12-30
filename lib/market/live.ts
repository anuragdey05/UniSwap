"use client";

import { useEffect, useState } from "react";
import type { AuctionState, Message, Notification } from "./types";

// Stubs: they follow the server value and receive nothing live yet.

function useFollow<T>(initial: T) {
  const [value, setValue] = useState(initial);
  useEffect(() => setValue(initial), [initial]);
  return value;
}

export function useLiveAuction(_listingId: string, initial: AuctionState): AuctionState {
  return useFollow(initial);
}

/** Every message in the conversation, oldest first, including ones that arrive live. */
export function useLiveMessages(_conversationId: string, initial: Message[]): Message[] {
  return useFollow(initial);
}

export function useLiveNotifications(initial: Notification[]): Notification[] {
  return useFollow(initial);
}
