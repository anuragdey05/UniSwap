import Link from "next/link";
import { rupees } from "@/lib/format";
import type { ListingCard } from "@/lib/market/types";
import { Ends } from "@/components/ui/ends";

/** The auctions about to close, pinned up as notices. */
export function Board({ listings }: { listings: ListingCard[] }) {
  return (
    <section className="board" aria-labelledby="board-title">
      <div className="board-in">
        <div className="board-head">
          <h1 id="board-title">Auctions ending soon</h1>
          <Link href="/?format=auction&sort=ending">See all auctions</Link>
        </div>
        <ul>
          {listings.map((listing) => listing.auction && (
            <li key={listing.id}>
              <Link className="sheet paper" data-cat={listing.category.slug} href={`/listings/${listing.id}`}>
                <h3>{listing.title}</h3>
                <span />
                <div className="sheet-foot">
                  <div>
                    <small>{listing.auction.bidCount ? "Current bid" : "Starts at"}</small>
                    <span className="price">{rupees(listing.auction.currentPrice)}</span>
                  </div>
                  <Ends at={listing.auction.endsAt} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
