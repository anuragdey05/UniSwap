"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { topics, type LiveEvents } from "@/lib/backend/types";
import { createClient } from "@/lib/supabase/client";
import { applyAuctionUpdate, newerAuction, toMessage } from "./map";
import type { AuctionState, Message, Notification } from "./types";

type Handlers<E> = { [K in keyof E]?: (payload: E[K]) => void };

// A client gives back the old channel while it is still closing, so opening the
// same topic again has to wait for that.
const closing = new Map<string, Promise<unknown>>();

/**
 * Listens to a private channel. Events sent while the connection was down are
 * lost, so a reconnect also reloads the page's server data.
 */
function useChannel<E extends LiveEvents[keyof LiveEvents]>(
  topic: string,
  handlers: Handlers<E>,
  { reloadOnConnect = false } = {},
) {
  const router = useRouter();
  const latest = useRef(handlers);
  useEffect(() => { latest.current = handlers; });

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let connectedBefore = reloadOnConnect;
    let stopped = false;

    async function open() {
      await closing.get(topic);
      // The database checks who may listen, so the student's token has to go first.
      await supabase.realtime.setAuth();
      if (stopped) return;
      channel = supabase.channel(topic, { config: { private: true } });
      for (const event of Object.keys(latest.current) as (keyof E & string)[]) {
        channel.on("broadcast", { event }, ({ payload }) => latest.current[event]?.(payload as E[typeof event]));
      }
      channel.subscribe((status) => {
        if (status !== "SUBSCRIBED" || stopped) return;
        if (connectedBefore) router.refresh();
        connectedBefore = true;
      });
    }
    // Without live updates the page still works, one reload behind.
    open().catch(() => {});

    return () => {
      stopped = true;
      if (!channel) return;
      const done = supabase.removeChannel(channel).catch(() => {}).finally(() => {
        if (closing.get(topic) === done) closing.delete(topic);
      });
      closing.set(topic, done);
    };
  }, [topic, router, reloadOnConnect]);
}

/** Joins what the server sent with what arrived live, without repeats. */
function merge<T extends { id: string }>(first: T[], second: T[]) {
  const seen = new Set(first.map((item) => item.id));
  return [...first, ...second.filter((item) => !seen.has(item.id))];
}

export function useLiveAuction(listingId: string, initial: AuctionState): AuctionState {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const shown = useRef(listingId);
  useEffect(() => {
    const same = shown.current === listingId;
    shown.current = listingId;
    setState((current) => (same ? newerAuction(current, initial) : initial));
  }, [listingId, initial]);

  useChannel<LiveEvents["listing"]>(topics.listing(listingId), {
    auction_updated: (update) => {
      setState((current) => applyAuctionUpdate(current, update));
      if (update.isFinalized) router.refresh();
    },
    listing_updated: () => router.refresh(),
    // Catches a bid made after the page loaded but before this connected.
  }, { reloadOnConnect: true });

  // Close the auction on screen at its end time, before the server settles it.
  useEffect(() => {
    if (state.ended) return;
    const left = Date.parse(state.endsAt) - Date.now();
    // Browsers fire at once when a delay is over about 24.8 days.
    const timer = setTimeout(() => {
      if (Date.parse(state.endsAt) <= Date.now()) setState((current) => ({ ...current, ended: true }));
    }, Math.min(Math.max(left, 0) + 250, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [state.endsAt, state.ended]);

  return state;
}

/** Every message in the conversation, oldest first, including ones that arrive live. */
export function useLiveMessages(conversationId: string, initial: Message[]): Message[] {
  const [live, setLive] = useState<{ id: string; messages: Message[] }>({ id: conversationId, messages: [] });
  useChannel<LiveEvents["conversation"]>(topics.conversation(conversationId), {
    message_created: (message) => setLive((current) => ({
      id: conversationId,
      messages: merge(current.id === conversationId ? current.messages : [], [toMessage(message)]),
    })),
    // Catches a message sent after the page loaded but before this connected.
  }, { reloadOnConnect: true });
  return merge(initial, live.id === conversationId ? live.messages : [])
    .sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
}

/** Keeps the header's counts, and any page showing messages or notifications, up to date. */
export function useLiveInbox(viewerId: string) {
  const router = useRouter();
  useChannel<LiveEvents["user"]>(topics.user(viewerId), {
    notification_created: () => router.refresh(),
    message_received: () => router.refresh(),
  });
}

/** Newest first. The header's useLiveInbox reloads these when one arrives. */
export function useLiveNotifications(initial: Notification[]): Notification[] {
  return initial;
}
