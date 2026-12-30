import type { Metadata } from "next";
import { ChatFrame } from "@/components/messages/chat-frame";
import { getConversations } from "@/lib/market/queries";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesLayout({ children }: { children: React.ReactNode }) {
  return <main className="main"><ChatFrame conversations={await getConversations()}>{children}</ChatFrame></main>;
}
