"use client";

import { ArrowLeft, PaperPlaneRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { clock, shortDate } from "@/lib/format";
import { markConversationRead, sendMessage } from "@/lib/market/actions";
import { useLiveMessages } from "@/lib/market/live";
import type { Conversation, Message } from "@/lib/market/types";
import { Thumb } from "@/components/ui/bits";

type Outgoing = Message & { failed?: string };

export function Talk({ conversation, viewerId }: { conversation: Conversation; viewerId: string }) {
  const { id, other, listing } = conversation;
  const received = useLiveMessages(id, conversation.messages);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [draft, setDraft] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Whether the student is at the newest message, or has scrolled up to read.
  const atEnd = useRef(true);
  const [below, setBelow] = useState(false);

  // A sent message can arrive through the live feed as well, so show each id once.
  const known = new Set(received.map((message) => message.id));
  const messages: Outgoing[] = [...received, ...outgoing.filter((message) => !known.has(message.id))];
  const last = messages.at(-1);
  const lastId = last?.id;
  const lastIsMine = last?.senderId === viewerId;

  function toEnd() {
    atEnd.current = true;
    setBelow(false);
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }

  useEffect(() => {
    if (atEnd.current) toEnd();
    else if (!lastIsMine) setBelow(true);
  }, [lastId, lastIsMine]);
  // The log shrinks when a phone's keyboard opens or a draft grows.
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const observer = new ResizeObserver(() => { if (atEnd.current) log.scrollTo({ top: log.scrollHeight }); });
    observer.observe(log);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { markConversationRead(id).catch(() => {}); }, [id, received.length]);

  async function send(body: string, replaces?: string) {
    const temporary: Outgoing = { id: `sending-${crypto.randomUUID()}`, senderId: viewerId, body, sentAt: new Date().toISOString() };
    atEnd.current = true;
    setOutgoing((all) => [...all.filter((m) => m.id !== replaces), temporary]);
    const result = await sendMessage(id, body).catch(() => null);
    setOutgoing((all) => all.map((m) => m.id !== temporary.id ? m
      : result?.ok ? result.data
      : { ...m, id: `failed-${m.id}`, failed: result ? result.message : "Not sent. Check your connection." }));
  }

  function submit() {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    inputRef.current?.focus();
    void send(body);
  }

  let day = "";
  return (
    <section className="talk" aria-label={`Conversation with ${other.name}`}>
      <header className="talk-head">
        <Link className="btn-icon back" href="/messages" aria-label="Back to messages"><ArrowLeft size={22} weight="bold" /></Link>
        <Thumb photo={listing.photo} category={listing.category} />
        <div>
          <h2 className="cut"><Link href={`/people/${other.id}`}>{other.name}</Link></h2>
          <p className="cut"><Link href={`/listings/${listing.id}`}>{listing.title}</Link></p>
        </div>
      </header>
      <div className="log-scroll" ref={logRef} tabIndex={0} role="log" aria-label="Messages" onScroll={({ currentTarget: log }) => {
        atEnd.current = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
        if (atEnd.current) setBelow(false);
      }}>
        <div className="log">
          {!messages.length && <p className="day">Say hello and ask what you want to know about the item.</p>}
          {messages.map((message) => {
            const messageDay = shortDate(message.sentAt);
            const newDay = messageDay !== day;
            day = messageDay;
            const mine = message.senderId === viewerId;
            return (
              <Fragment key={message.id}>
                {newDay && <p className="day">{messageDay}</p>}
                <p className={`bubble${mine ? " mine" : ""}${message.id.startsWith("sending-") ? " sending" : ""}`}>
                  <span className="visually-hidden">{mine ? "You" : other.name}: </span>{message.body}<time dateTime={message.sentAt}>{clock(message.sentAt)}</time>
                </p>
                {message.failed && <p className="failed" role="alert">{message.failed} <button type="button" className="btn-text" onClick={() => send(message.body, message.id)}>Send again</button></p>}
              </Fragment>
            );
          })}
        </div>
      </div>
      {below && <button type="button" className="btn log-new" onClick={toEnd}>New message below</button>}
      <form className="compose" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <textarea ref={inputRef} className="input" aria-label="Message" placeholder="Write a message" rows={1} maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
        <button className="btn btn-main" disabled={!draft.trim()}><PaperPlaneRight size={18} weight="bold" aria-hidden="true" />Send</button>
      </form>
    </section>
  );
}
