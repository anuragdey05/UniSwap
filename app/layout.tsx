import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "UniSwap", template: "%s | UniSwap" },
  description: "Buy, sell and bid with verified students at your college.",
};

export const viewport: Viewport = { themeColor: "#0f5545", viewportFit: "cover" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The security policy uses a fresh nonce per request, so no page may be prerendered.
  await connection();
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
