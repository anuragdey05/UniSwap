"use client";

import { useState } from "react";
import { parseRupees, rupees } from "@/lib/format";
import { makeOffer } from "@/lib/market/actions";
import { Dialog } from "@/components/ui/dialog";
import { MoneyField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";
import { BuyDialog } from "./buy-dialog";

type Props = { listingId: string; title: string; price: number; canBuy: boolean; canOffer: boolean };

export function FixedPricePanel({ listingId, title, price, canBuy, canOffer }: Props) {
  const [open, setOpen] = useState<"buy" | "offer" | null>(null);
  const close = () => setOpen(null);
  return (
    <section className="deal-box" aria-label="Price">
      <p className="big-price">{rupees(price)}</p>
      {canBuy && (
        <div className="stack-tight">
          <button type="button" className="btn btn-main btn-wide" onClick={() => setOpen("buy")}>Buy now</button>
          {canOffer && <button type="button" className="btn btn-wide" onClick={() => setOpen("offer")}>Make an offer</button>}
          <p className="muted">You pay the seller in person when you meet.</p>
        </div>
      )}
      <BuyDialog open={open === "buy"} onClose={close} listingId={listingId} title={title} price={price} />
      <Dialog open={open === "offer"} onClose={close} title="Make an offer"><OfferForm listingId={listingId} price={price} onDone={close} /></Dialog>
    </section>
  );
}

function OfferForm({ listingId, price, onDone }: { listingId: string; price: number; onDone: () => void }) {
  const { pending, error, setError, submit } = useSubmit();
  const toast = useToast();
  return (
    <form className="stack" noValidate onSubmit={(event) => {
      event.preventDefault();
      const amount = parseRupees(String(new FormData(event.currentTarget).get("amount")));
      if (!amount) return setError("Enter your offer as an amount, such as 1500.");
      if (amount >= price) return setError(`The asking price is ${rupees(price)}. Offer less, or use Buy now.`);
      submit(() => makeOffer(listingId, amount), () => { toast("Offer sent"); onDone(); });
    }}>
      <MoneyField label="Your offer" name="amount" autoFocus error={error ?? undefined} hint={`Asking price ${rupees(price)}. The seller has 48 hours to reply. If they accept, the item is reserved for you.`} />
      <button className="btn btn-main" disabled={pending}>{pending ? "Sending…" : "Send offer"}</button>
    </form>
  );
}
