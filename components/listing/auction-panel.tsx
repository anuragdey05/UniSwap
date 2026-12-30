"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { dateAndTime, parseRupees, rupees } from "@/lib/format";
import { placeBid } from "@/lib/market/actions";
import { useLiveAuction } from "@/lib/market/live";
import type { AuctionState } from "@/lib/market/types";
import { Ends } from "@/components/ui/ends";
import { MoneyField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";
import { BuyDialog } from "./buy-dialog";

export function AuctionPanel({ listingId, title, initial, canBid }: { listingId: string; title: string; initial: AuctionState; canBid: boolean }) {
  const auction = useLiveAuction(listingId, initial);
  const router = useRouter();
  const toast = useToast();
  const { pending, error, setError, submit } = useSubmit();
  const [amount, setAmount] = useState("");
  const [buying, setBuying] = useState(false);
  const { mine, minimumBid, increment } = auction;

  // Someone who leads can only raise their own maximum, so that sets their floor.
  const floor = mine?.leading ? mine.maximum + increment : minimumBid;
  const typed = parseRupees(amount);
  const open = canBid && !auction.ended;

  return (
    <section className="deal-box" aria-label="Auction">
      <div className="bid-head">
        <div>
          <p className="muted">{auction.bidCount ? "Current bid" : "Starts at"}</p>
          <p className="big-price">{rupees(auction.currentPrice)}</p>
        </div>
        <div>
          <p><Ends at={auction.endsAt} onEnd={() => router.refresh()} /></p>
          <p className="muted">{auction.bidCount === 1 ? "1 bid" : `${auction.bidCount} bids`}</p>
        </div>
      </div>

      <div aria-live="polite">
        {mine && !auction.ended && (
          <div className="standing">
            <strong className={mine.leading ? "good-text" : "status-live"}>{mine.leading ? "You're the highest bidder" : "You've been outbid"}</strong>
            {mine.leading ? "Your" : "Your last"} maximum is {rupees(mine.maximum)}. Only you can see it.
          </div>
        )}
        {mine && auction.ended && (
          <div className="standing"><strong>{!mine.leading ? "Someone else won this auction" : auction.reserve === "not_met" ? "The reserve wasn't met, so the item didn't sell" : "You won this auction"}</strong></div>
        )}
      </div>
      {auction.reserve !== "none" && !auction.ended && (
        <p className="muted">{auction.reserve === "met" ? "The seller's reserve is met, so this will sell." : "The seller's reserve isn't met yet. The item won't sell below it."}</p>
      )}

      {open && (
        <form className="stack" noValidate onSubmit={(event) => {
          event.preventDefault();
          if (!typed) return setError("Enter your maximum as an amount, such as 1500.");
          if (typed < floor) return setError(`Enter ${rupees(floor)} or more.`);
          submit(() => placeBid(listingId, typed), ({ leading }) => {
            setAmount("");
            toast(leading ? "You're the highest bidder" : "Another student's maximum is higher. Raise yours to take the lead.");
          });
        }}>
          <MoneyField label={mine?.leading ? "Raise your maximum" : "Your maximum bid"} value={amount} onChange={(event) => { setAmount(event.target.value); setError(null); }} placeholder={String(floor)}
            hint="We bid for you, one step at a time, only as high as needed." error={error ?? undefined} />
          <div className="quick" aria-label="Suggested amounts" role="group">
            {[floor, floor + increment * 2, floor + increment * 5].map((n) => <button key={n} type="button" className="btn" onClick={() => { setAmount(String(n)); setError(null); }}>{rupees(n)}</button>)}
          </div>
          <button className="btn btn-main" disabled={pending}>{pending ? "Placing bid…" : typed && typed >= floor ? `Bid up to ${rupees(typed)}` : "Place bid"}</button>
        </form>
      )}
      {open && auction.buyNowPrice !== null && (
        <div className="or-line stack-tight">
          <button type="button" className="btn" onClick={() => setBuying(true)}>Buy now for {rupees(auction.buyNowPrice)}</button>
          <p className="muted">Available until the first bid.</p>
          <BuyDialog open={buying} onClose={() => setBuying(false)} listingId={listingId} title={title} price={auction.buyNowPrice} />
        </div>
      )}
      {!auction.ended && <p className="muted">Closes {dateAndTime(auction.endsAt)}. A bid in the last two minutes adds two more.</p>}
    </section>
  );
}
