import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Shell } from "@/components/shell/shell";
import { getViewer } from "@/lib/market/queries";

export default async function MarketLayout({ children }: { children: React.ReactNode }) {
  // Never prerender these pages: each one belongs to the signed-in student.
  await connection();
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  return <Shell viewer={viewer}>{children}</Shell>;
}
