"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeListing } from "@/lib/market/actions";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";

export function SellerTools({ listingId }: { listingId: string }) {
  const [confirming, setConfirming] = useState(false);
  const { pending, error, submit } = useSubmit();
  const toast = useToast();
  const router = useRouter();
  return (
    <div className="btn-row">
      <Link className="btn" href={`/listings/${listingId}/edit`}>Edit listing</Link>
      <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>Remove listing</button>
      <Dialog open={confirming} onClose={() => setConfirming(false)} title="Remove this listing?">
        <div className="stack">
          <p>Other students will no longer see it, and open offers will close. You can&apos;t undo this.</p>
          {error && <p className="error-text" role="alert">{error}</p>}
          <div className="btn-row">
            <button type="button" className="btn btn-danger" disabled={pending} onClick={() => submit(() => removeListing(listingId), () => { toast("Listing removed"); router.push("/activity?view=selling"); })}>{pending ? "Removing…" : "Remove listing"}</button>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>Keep it</button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
