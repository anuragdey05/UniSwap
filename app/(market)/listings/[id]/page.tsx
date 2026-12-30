import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { SaveButton } from "@/components/browse/save-button";
import { AuctionPanel } from "@/components/listing/auction-panel";
import { FixedPricePanel } from "@/components/listing/fixed-price-panel";
import { Gallery } from "@/components/listing/gallery";
import { MessageButton } from "@/components/listing/message-button";
import { OfferRow } from "@/components/listing/offer-row";
import { SellerTools } from "@/components/listing/seller-tools";
import { Avatar } from "@/components/ui/bits";
import { ReportButton } from "@/components/ui/report";
import { conditionNames, shortDate } from "@/lib/format";
import { getListing, getViewer } from "@/lib/market/queries";
import type { ListingStatus } from "@/lib/market/types";

const load = cache(getListing);

const closedText: Partial<Record<ListingStatus, string>> = {
  reserved: "This item is reserved for a buyer.",
  sold: "This item has been sold.",
  expired: "This auction ended without a sale.",
};

export async function generateMetadata({ params }: PageProps<"/listings/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id))?.title ?? "Listing not found" };
}

export default async function ListingPage({ params }: PageProps<"/listings/[id]">) {
  const { id } = await params;
  const [listing, viewer] = await Promise.all([load(id), getViewer()]);
  if (!viewer) redirect("/login");
  if (!listing) notFound();

  const { seller, isMine, auction, status } = listing;
  const live = status === "published";
  const waiting = listing.offers.some((offer) => offer.status === "pending");
  const offers = listing.offers.toSorted((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));

  return (
    <main className="main item">
      <div className="item-media">
        <Gallery photos={listing.photos} title={listing.title} category={listing.category} />
        <div className="item-body stack">
          <section>
            <h2>Description</h2>
            <p className="prose">{listing.description}</p>
          </section>
          <dl className="facts">
            <div><dt>Condition</dt><dd>{conditionNames[listing.condition]}</dd></div>
            <div><dt>Category</dt><dd><Link href={`/?category=${listing.category.slug}`}>{listing.category.name}</Link></dd></div>
            {listing.handoffLocation && <div><dt>Meet at</dt><dd>{listing.handoffLocation}</dd></div>}
            {listing.publishedAt && <div><dt>Listed</dt><dd>{shortDate(listing.publishedAt)}</dd></div>}
          </dl>
          {!isMine && <div><ReportButton type="listing" id={id} label="Report this listing" /></div>}
        </div>
      </div>

      <div className="item-side">
        <div className="item-title">
          <h1>{listing.title}</h1>
          {!isMine && <SaveButton id={id} title={listing.title} saved={listing.saved} />}
        </div>

        {closedText[status] && (
          <p className="standing">{closedText[status]} {listing.dealId && <Link href={isMine ? "/activity?view=selling" : "/activity"}>See the deal</Link>}</p>
        )}
        {status === "draft" && <p className="standing">This is a draft. Only you can see it.</p>}

        {auction ? <AuctionPanel listingId={id} title={listing.title} initial={auction} canBid={live && !isMine} />
          : <FixedPricePanel listingId={id} title={listing.title} price={listing.price ?? 0} canBuy={live && !isMine} canOffer={listing.acceptsOffers && !waiting} />}

        {offers.length > 0 && (
          <section className="deal-box" aria-labelledby="offers-title">
            <h2 id="offers-title">{isMine ? "Offers" : "Your offers"}</h2>
            <ul className="offers">{offers.map((offer) => <OfferRow key={offer.id} offer={offer} viewerId={viewer.id} />)}</ul>
          </section>
        )}

        {isMine ? (
          (live || status === "draft") && (auction?.bidCount
            ? <p className="muted">This auction has bids, so it can&apos;t be edited or removed.</p>
            : <SellerTools listingId={id} />)
        ) : (
          <div className="seller">
            <Avatar person={seller} />
            <div>
              <Link href={`/people/${seller.id}`}>{seller.name}</Link>
              <p className="muted">{seller.rating ? `${seller.rating} out of 5, ${seller.completedSales} sold` : "No reviews yet"}</p>
            </div>
            <MessageButton listingId={id}>Message seller</MessageButton>
          </div>
        )}
      </div>
    </main>
  );
}
