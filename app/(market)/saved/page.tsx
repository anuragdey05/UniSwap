import type { Metadata } from "next";
import Link from "next/link";
import { ListingGrid } from "@/components/browse/listing-card";
import { Blank } from "@/components/ui/bits";
import { getSaved } from "@/lib/market/queries";

export const metadata: Metadata = { title: "Saved" };

export default async function SavedPage() {
  const listings = await getSaved();
  return (
    <main className="main">
      <div className="page-head"><h1>Saved</h1></div>
      {listings.length ? <ListingGrid listings={listings} /> : (
        <Blank title="You haven't saved anything" action={<Link className="btn btn-main" href="/">Browse listings</Link>}>Tap the heart on a listing to keep it here.</Blank>
      )}
    </main>
  );
}
