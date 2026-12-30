"use client";

import { useRouter } from "next/navigation";
import { rupees } from "@/lib/format";
import { buyNow } from "@/lib/market/actions";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";

export function BuyDialog({ open, onClose, listingId, title, price }: { open: boolean; onClose: () => void; listingId: string; title: string; price: number }) {
  const router = useRouter();
  const toast = useToast();
  const { pending, error, submit } = useSubmit();
  return (
    <Dialog open={open} onClose={onClose} title={`Buy for ${rupees(price)}?`}>
      <div className="stack">
        <p>{title} will be reserved for you. You then agree on a time with the seller, check the item, and pay them in person.</p>
        <p className="muted">UniSwap never takes payment, so don&apos;t send money before you have seen the item.</p>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button type="button" className="btn btn-main" disabled={pending} onClick={() => submit(() => buyNow(listingId), () => {
          toast("Reserved for you");
          router.push("/activity");
        })}>{pending ? "Reserving…" : `Buy for ${rupees(price)}`}</button>
      </div>
    </Dialog>
  );
}
