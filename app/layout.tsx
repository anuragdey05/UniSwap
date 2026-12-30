import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "UniSwap | Your campus marketplace",
  description: "Buy, sell and bid safely within your college community.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Scripts need a fresh nonce per request, so no page may be prerendered.
  await connection();

  return (
    <html lang="en">
      <body className={GeistSans.className}>{children}</body>
    </html>
  );
}
