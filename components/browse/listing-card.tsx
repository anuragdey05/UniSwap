import Link from "next/link";
import { askingPrice, conditionNames } from "@/lib/format";
import type { ListingCard as Listing, ListingStatus } from "@/lib/market/types";
import { ItemPicture } from "@/components/ui/bits";
import { Ends } from "@/components/ui/ends";
import { SaveButton } from "./save-button";

const statusTag: Partial<Record<ListingStatus, string>> = { draft: "Draft", reserved: "Reserved", sold: "Sold", expired: "Ended", removed: "Removed" };

export function ListingCard({ listing, own }: { listing: Listing; own?: boolean }) {
  const { auction, status } = listing;
  const tag = statusTag[status];
  return (
    <li className="card">
      <Link href={own && status === "draft" ? `/listings/${listing.id}/edit` : `/listings/${listing.id}`}>
        <div className="card-pic">
          <ItemPicture photo={listing.photo} title={listing.title} category={listing.category} />
          {tag && <span className="gone">{tag}</span>}
        </div>
        <p className="price">{askingPrice(listing)}</p>
        <h3>{listing.title}</h3>
        <p className="card-meta">
          {auction && status === "published"
            ? <>{auction.bidCount === 1 ? "1 bid" : `${auction.bidCount} bids`}, <Ends at={auction.endsAt} /></>
            : <>{conditionNames[listing.condition]}{listing.acceptsOffers && status === "published" ? ", takes offers" : ""}</>}
        </p>
      </Link>
      {!own && <SaveButton id={listing.id} title={listing.title} saved={listing.saved} />}
    </li>
  );
}

export function ListingGrid({ listings, own }: { listings: Listing[]; own?: boolean }) {
  return <ul className="grid">{listings.map((listing) => <ListingCard key={listing.id} listing={listing} own={own} />)}</ul>;
}
