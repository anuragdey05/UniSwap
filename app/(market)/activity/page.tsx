import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DealRow } from "@/components/account/deal-row";
import { ListingGrid } from "@/components/browse/listing-card";
import { OfferRow } from "@/components/listing/offer-row";
import { Blank, Thumb } from "@/components/ui/bits";
import { Ends } from "@/components/ui/ends";
import { rupees } from "@/lib/format";
import { getActivity, getViewer } from "@/lib/market/queries";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  const [{ view }, activity, viewer] = await Promise.all([searchParams, getActivity(), getViewer()]);
  if (!viewer) redirect("/login");
  const selling = view === "selling";
  const deals = activity.deals.filter((deal) => (deal.role === "seller") === selling);
  const offers = activity.offers.filter((offer) => (offer.buyer.id !== viewer.id) === selling);
  const bids = selling ? [] : activity.bids;
  const listings = selling ? activity.listings : [];
  const empty = !deals.length && !offers.length && !bids.length && !listings.length;

  return (
    <main className="main">
      <div className="page-head"><h1>Activity</h1></div>
      <nav className="tabs" aria-label="Activity">
        <Link href="/activity" aria-current={selling ? undefined : "page"}>Buying</Link>
        <Link href="/activity?view=selling" aria-current={selling ? "page" : undefined}>Selling</Link>
      </nav>

      {empty && (selling
        ? <Blank title="You aren't selling anything" action={<Link className="btn btn-main" href="/sell">Sell an item</Link>}>Your listings, the offers on them and your sales will be here.</Blank>
        : <Blank title="You haven't bid or made an offer" action={<Link className="btn btn-main" href="/">Browse listings</Link>}>Your bids, offers and purchases will be here.</Blank>)}

      {deals.length > 0 && (
        <section className="group narrow"><h2>{selling ? "Sales" : "Purchases"}</h2><ul className="rows">{deals.map((deal) => <DealRow key={deal.id} deal={deal} />)}</ul></section>
      )}
      {bids.length > 0 && (
        <section className="group narrow">
          <h2>Bids</h2>
          <ul className="rows">
            {bids.map(({ listing, maximum, leading }) => {
              const live = listing.status === "published";
              return (
                <li key={listing.id}>
                  <Thumb photo={listing.photo} category={listing.category} />
                  <div>
                    <Link className="title" href={`/listings/${listing.id}`}>{listing.title}</Link>
                    <p className={leading ? "status status-good" : "status status-bad"}>{live ? (leading ? "Highest bidder" : "Outbid") : leading ? "Highest bid when it closed" : "Lost"}</p>
                    <p className="muted">Your maximum {rupees(maximum)}</p>
                  </div>
                  <div className="end"><p className="price">{rupees(listing.auction?.currentPrice ?? 0)}</p>{live && listing.auction && <Ends at={listing.auction.endsAt} />}</div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {offers.length > 0 && (
        <section className="group narrow"><h2>Offers</h2><ul className="offers">{offers.map((offer) => <OfferRow key={offer.id} offer={offer} viewerId={viewer.id} showListing />)}</ul></section>
      )}
      {listings.length > 0 && <section className="group"><h2>Your listings</h2><ListingGrid listings={listings} own /></section>}
    </main>
  );
}
