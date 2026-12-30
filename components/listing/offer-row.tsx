"use client";

import Link from "next/link";
import { useState } from "react";
import { dateAndTime, offerStatusNames, parseRupees, rupees } from "@/lib/format";
import { respondToOffer } from "@/lib/market/actions";
import type { Offer } from "@/lib/market/types";
import { Dialog } from "@/components/ui/dialog";
import { MoneyField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";

export function OfferRow({ offer, viewerId, showListing }: { offer: Offer; viewerId: string; showListing?: boolean }) {
  const { pending, error, submit } = useSubmit();
  const toast = useToast();
  const [countering, setCountering] = useState(false);
  const iAmBuyer = offer.buyer.id === viewerId;
  const fromMe = (offer.from === "buyer") === iAmBuyer;
  const open = offer.status === "pending";
  const amount = rupees(offer.amount);
  const act = (response: "accept" | "decline" | "withdraw", done: string) => submit(() => respondToOffer(offer.id, response), () => toast(done));

  return (
    <li>
      <div className="offer-line">
        <div>
          {showListing && <Link href={`/listings/${offer.listing.id}`}><strong>{offer.listing.title}</strong></Link>}
          <p>{fromMe ? "You offered" : iAmBuyer ? "The seller asks for" : <><Link href={`/people/${offer.buyer.id}`}>{offer.buyer.name}</Link> offered</>}</p>
          <p className="muted">{open ? `Open until ${dateAndTime(offer.expiresAt)}` : offerStatusNames[offer.status]}</p>
        </div>
        <p className="price">{amount}</p>
      </div>
      {open && (
        <div className="btn-row">
          {fromMe ? (
            <button type="button" className="btn" disabled={pending} onClick={() => act("withdraw", "Offer withdrawn")}>Withdraw offer</button>
          ) : (
            <>
              <button type="button" className="btn btn-main" disabled={pending} onClick={() => act("accept", "Offer accepted. Agree on a time to meet.")}>Accept {amount}</button>
              <button type="button" className="btn" disabled={pending} onClick={() => setCountering(true)}>Counter</button>
              <button type="button" className="btn" disabled={pending} onClick={() => act("decline", "Offer declined")}>Decline</button>
            </>
          )}
        </div>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
      <Dialog open={countering} onClose={() => setCountering(false)} title={`Counter ${amount}`}>
        <CounterForm offer={offer} onDone={() => { setCountering(false); toast("Counter-offer sent"); }} />
      </Dialog>
    </li>
  );
}

function CounterForm({ offer, onDone }: { offer: Offer; onDone: () => void }) {
  const { pending, error, setError, submit } = useSubmit();
  return (
    <form className="stack" noValidate onSubmit={(event) => {
      event.preventDefault();
      const amount = parseRupees(String(new FormData(event.currentTarget).get("amount")));
      if (!amount) return setError("Enter an amount, such as 1500.");
      if (amount === offer.amount) return setError("That is the same amount. Accept the offer instead.");
      submit(() => respondToOffer(offer.id, "counter", amount), onDone);
    }}>
      <MoneyField label="Your price" name="amount" autoFocus error={error ?? undefined} hint="This replaces the current offer." />
      <button className="btn btn-main" disabled={pending}>{pending ? "Sending…" : "Send counter-offer"}</button>
    </form>
  );
}
