import { notFound, redirect } from "next/navigation";
import { Talk } from "@/components/messages/talk";
import { getConversation, getViewer } from "@/lib/market/queries";

export default async function ConversationPage({ params }: PageProps<"/messages/[id]">) {
  const [conversation, viewer] = await Promise.all([getConversation((await params).id), getViewer()]);
  if (!viewer) redirect("/login");
  if (!conversation) notFound();
  return <Talk key={conversation.id} conversation={conversation} viewerId={viewer.id} />;
}
