"use client";

import { Star } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useState } from "react";
import { dateAndTime, dealStatusNames, rupees } from "@/lib/format";
import { cancelDeal, confirmHandoff, leaveReview } from "@/lib/market/actions";
import type { Deal } from "@/lib/market/types";
import { MessageButton } from "@/components/listing/message-button";
import { Thumb } from "@/components/ui/bits";
import { Dialog } from "@/components/ui/dialog";
import { TextArea } from "@/components/ui/field";
import { ReportButton } from "@/components/ui/report";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";

export function DealRow({ deal }: { deal: Deal }) {
  const [open, setOpen] = useState<"confirm" | "cancel" | "review" | null>(null);
  const close = () => setOpen(null);
  const { listing, other, role } = deal;
  const waiting = deal.status === "pending_handoff";
  const verb = role === "buyer" ? "received" : "handed over";

  return (
    <li>
      <Thumb photo={listing.photo} category={listing.category} />
      <div>
        <Link className="title" href={`/listings/${listing.id}`}>{listing.title}</Link>
        <p>{role === "buyer" ? "From" : "To"} <Link href={`/people/${other.id}`}>{other.name}</Link></p>
        <p className="muted">
          {!waiting ? dealStatusNames[deal.status]
            : deal.confirmedByMe ? `You confirmed. Waiting for ${other.name}.`
            : deal.confirmedByOther ? `${other.name} confirmed. Your turn.`
            : `Meet by ${dateAndTime(deal.dueAt)}`}
        </p>
      </div>
      <p className="price end">{rupees(deal.price)}</p>
      <div className="wide btn-row">
        {waiting && !deal.confirmedByMe && <button type="button" className="btn btn-main" onClick={() => setOpen("confirm")}>I {verb} it</button>}
        {waiting && <MessageButton listingId={listing.id} buyerId={role === "seller" ? other.id : undefined}>Message {other.name.split(" ")[0]}</MessageButton>}
        {waiting && !deal.confirmedByMe && !deal.confirmedByOther && <button type="button" className="btn" onClick={() => setOpen("cancel")}>Cancel deal</button>}
        {waiting && <ReportButton type="deal" id={deal.id} label="Report a problem" />}
        {deal.status === "completed" && !deal.reviewedByMe && <button type="button" className="btn" onClick={() => setOpen("review")}>Leave a review</button>}
      </div>
      <Dialog open={open === "confirm"} onClose={close} title={role === "buyer" ? "Did you get the item?" : "Did you hand it over?"}><ConfirmForm deal={deal} verb={verb} onDone={close} /></Dialog>
      <Dialog open={open === "cancel"} onClose={close} title="Cancel this deal?"><CancelForm deal={deal} onDone={close} /></Dialog>
      <Dialog open={open === "review"} onClose={close} title={`Review ${other.name}`}><ReviewForm deal={deal} onDone={close} /></Dialog>
    </li>
  );
}

type FormProps = { deal: Deal; onDone: () => void };

function ConfirmForm({ deal, verb, onDone }: FormProps & { verb: string }) {
  const { pending, error, submit } = useSubmit();
  const toast = useToast();
  return (
    <div className="stack">
      <p>Confirm only after you have met, checked {deal.listing.title} and settled the {rupees(deal.price)}. You can&apos;t undo this.</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button type="button" className="btn btn-main" disabled={pending} onClick={() => submit(() => confirmHandoff(deal.id), () => { toast("Handoff confirmed"); onDone(); })}>{pending ? "Confirming…" : `Yes, I ${verb} it`}</button>
    </div>
  );
}

function CancelForm({ deal, onDone }: FormProps) {
  const { pending, error, setError, submit } = useSubmit();
  const toast = useToast();
  return (
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      const reason = String(new FormData(event.currentTarget).get("reason")).trim();
      if (!reason) return setError("Say why, so the other student knows.");
      submit(() => cancelDeal(deal.id, reason), () => { toast("Deal cancelled"); onDone(); });
    }}>
      <TextArea label="Reason" name="reason" maxLength={500} hint={`${deal.other.name} will see this.`} error={error ?? undefined} />
      <button className="btn btn-danger" disabled={pending}>{pending ? "Cancelling…" : "Cancel deal"}</button>
    </form>
  );
}

function ReviewForm({ deal, onDone }: FormProps) {
  const { pending, error, setError, submit } = useSubmit();
  const [rating, setRating] = useState(0);
  const toast = useToast();
  return (
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      if (!rating) return setError("Choose a rating.");
      const body = String(new FormData(event.currentTarget).get("body")).trim() || null;
      submit(() => leaveReview(deal.id, rating, body), () => { toast("Review posted"); onDone(); });
    }}>
      <fieldset>
        <legend className="field-label">Rating</legend>
        <div className="rate">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n}>
              <input className="visually-hidden" type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} />
              <Star size={30} weight={n <= rating ? "fill" : "regular"} aria-hidden="true" /><span className="visually-hidden">{n} out of 5</span>
            </label>
          ))}
        </div>
      </fieldset>
      <TextArea label="What went well or badly? (optional)" name="body" maxLength={500} hint="Everyone on campus can read this." />
      {error && <p className="error-text" role="alert">{error}</p>}
      <button className="btn btn-main" disabled={pending}>{pending ? "Posting…" : "Post review"}</button>
    </form>
  );
}
