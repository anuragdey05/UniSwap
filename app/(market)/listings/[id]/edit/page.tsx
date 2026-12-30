import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SellForm } from "@/components/sell/sell-form";
import { getEditableListing, listCategories } from "@/lib/market/queries";

export const metadata: Metadata = { title: "Edit listing" };

export default async function EditListingPage({ params }: PageProps<"/listings/[id]/edit">) {
  const [listing, categories] = await Promise.all([getEditableListing((await params).id), listCategories()]);
  if (!listing) notFound();
  return (
    <main className="main narrow">
      <div className="page-head"><h1>{listing.status === "draft" ? "Finish your draft" : "Edit listing"}</h1></div>
      <SellForm categories={categories} listing={listing} />
    </main>
  );
}
