"use client";

import { useRouter } from "next/navigation";
import { startConversation } from "@/lib/market/actions";
import { useSubmit } from "@/components/ui/use-submit";

export function MessageButton({ listingId, buyerId, children }: { listingId: string; buyerId?: string; children: React.ReactNode }) {
  const router = useRouter();
  const { pending, error, submit } = useSubmit();
  return (
    <>
      <button type="button" className="btn" disabled={pending} onClick={() => submit(() => startConversation(listingId, buyerId), ({ conversationId }) => router.push(`/messages/${conversationId}`))}>{children}</button>
      {error && <p className="error-text" role="alert">{error}</p>}
    </>
  );
}
