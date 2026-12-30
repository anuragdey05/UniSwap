"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { topics, type LiveEvents } from "@/lib/backend/types";
import { createClient } from "@/lib/supabase/client";
import { applyAuctionUpdate, toMessage, toNotification } from "./map";
import type { AuctionState, Message, Notification } from "./types";

type Handlers<E> = { [K in keyof E]?: (payload: E[K]) => void };

/**
 * Listens to a private channel. Events sent while the connection was down are
 * lost, so a reconnect also reloads the page's server data.
 */
function useChannel<E extends LiveEvents[keyof LiveEvents]>(
  topic: string | null,
  handlers: Handlers<E>,
  { reloadOnConnect = false } = {},
) {
  const router = useRouter();
  const latest = useRef(handlers);
  useEffect(() => { latest.current = handlers; });

  useEffect(() => {
    if (!topic) return;
    const supabase = createClient();
    const channel = supabase.channel(topic, { config: { private: true } });
    for (const event of Object.keys(latest.current) as (keyof E & string)[]) {
      channel.on("broadcast", { event }, ({ payload }) => latest.current[event]?.(payload as E[typeof event]));
    }

    let stopped = false;
    let connectedBefore = reloadOnConnect;
    // The database checks who may listen, so the student's token has to go first.
    void supabase.realtime.setAuth().then(() => {
      if (stopped) return;
      channel.subscribe((status) => {
        if (status !== "SUBSCRIBED" || stopped) return;
        if (connectedBefore) router.refresh();
        connectedBefore = true;
      });
    });
    return () => {
      stopped = true;
      void supabase.removeChannel(channel);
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
  useEffect(() => setState(initial), [initial]);

  useChannel<LiveEvents["listing"]>(topics.listing(listingId), {
    auction_updated: (update) => {
      setState((current) => applyAuctionUpdate(current, update));
      if (update.isFinalized) router.refresh();
    },
    listing_updated: () => router.refresh(),
  });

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

/** Newest first. */
export function useLiveNotifications(initial: Notification[]): Notification[] {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [live, setLive] = useState<Notification[]>([]);

  useEffect(() => {
    let stopped = false;
    void createClient().auth.getSession().then(({ data }) => {
      if (!stopped) setUserId(data.session?.user.id ?? null);
    });
    return () => { stopped = true; };
  }, []);

  useChannel<LiveEvents["user"]>(userId && topics.user(userId), {
    notification_created: (notification) => {
      setLive((current) => merge([toNotification(notification)], current));
      router.refresh();
    },
    message_received: () => router.refresh(),
  });
  // The server's copy comes first because it knows what has been read.
  return merge(initial, live).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
