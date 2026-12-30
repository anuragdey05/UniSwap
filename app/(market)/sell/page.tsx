import type { Metadata } from "next";
import { SellForm } from "@/components/sell/sell-form";
import { listCategories } from "@/lib/market/queries";

export const metadata: Metadata = { title: "Sell an item" };

export default async function SellPage() {
  return (
    <main className="main narrow">
      <div className="page-head"><h1>Sell an item</h1></div>
      <SellForm categories={await listCategories()} />
    </main>
  );
}
