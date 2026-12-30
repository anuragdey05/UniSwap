"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { whenShort } from "@/lib/format";
import type { ConversationSummary } from "@/lib/market/types";
import { Blank, Thumb } from "@/components/ui/bits";

export function ChatFrame({ conversations, children }: { conversations: ConversationSummary[]; children: React.ReactNode }) {
  const current = useSelectedLayoutSegment();

  if (!conversations.length && !current) {
    return (
      <>
        <div className="page-head"><h1>Messages</h1></div>
        <Blank title="No messages yet" action={<Link className="btn btn-main" href="/">Browse listings</Link>}>Open a listing and choose Message seller to ask about it.</Blank>
      </>
    );
  }
  return (
    <div className="chat" data-open={Boolean(current)}>
      <div className="chat-list">
        <h1>Messages</h1>
        <ul>
          {conversations.map((c) => (
            <li key={c.id}>
              <Link href={`/messages/${c.id}`} className={c.unread ? "unread" : undefined} aria-current={c.id === current ? "page" : undefined}>
                <Thumb photo={c.listing.photo} category={c.listing.category} />
                <div>
                  <h2 className="cut" style={{ fontSize: "1rem" }}>{c.other.name}</h2>
                  <p className="cut muted">{c.listing.title}</p>
                  <p className="cut">{c.lastMessage ? `${c.lastMessage.mine ? "You: " : ""}${c.lastMessage.body}` : "No messages yet"}</p>
                </div>
                <div className="chat-side">
                  {c.lastMessage && <time dateTime={c.lastMessage.sentAt}>{whenShort(c.lastMessage.sentAt)}</time>}
                  {c.unread > 0 && <span className="count">{c.unread}<span className="visually-hidden"> unread</span></span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {children}
    </div>
  );
}
