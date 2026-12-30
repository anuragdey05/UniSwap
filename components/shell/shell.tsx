"use client";

import { Bell, ChatCircle, Handshake, Heart, MagnifyingGlass, Plus, SquaresFour } from "@phosphor-icons/react/dist/ssr";
import Form from "next/form";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLiveInbox } from "@/lib/market/live";
import type { Viewer } from "@/lib/market/types";
import { Avatar } from "@/components/ui/bits";
import { ToastProvider } from "@/components/ui/toast";

function Count({ n, what }: { n: number; what: string }) {
  if (!n) return null;
  return <span className="count">{n > 99 ? "99+" : n}<span className="visually-hidden"> {what}</span></span>;
}

export function Shell({ viewer, children }: { viewer: Viewer; children: React.ReactNode }) {
  useLiveInbox(viewer.id);
  const path = usePathname();
  const q = useSearchParams().get("q") ?? "";
  const here = (href: string) => (href === "/" ? path === "/" : path.startsWith(href)) ? "page" as const : undefined;

  return (
    <ToastProvider>
      <a className="skip" href="#content">Skip to content</a>
      <header className="top">
        <div className="top-in">
          <Link className="brand" href="/">UniSwap</Link>
          <Form className="search" action="/" role="search">
            <MagnifyingGlass size={20} weight="bold" aria-hidden="true" />
            <input key={q} className="input" type="search" name="q" defaultValue={q} aria-label="Search listings" placeholder="Search listings" enterKeyHint="search" />
          </Form>
          <nav className="top-nav" aria-label="Main">
            <Link href="/saved" aria-current={here("/saved")}>Saved</Link>
            <Link href="/activity" aria-current={here("/activity")}>Activity</Link>
            <Link href="/messages" aria-current={here("/messages")}>Messages<Count n={viewer.unreadMessages} what="unread" /></Link>
            {viewer.isAdmin && <Link href="/admin/reports" aria-current={here("/admin")}>Reports</Link>}
            <Link className="btn" href="/sell">Sell an item</Link>
            <Link className="btn-icon keep" href="/notifications" aria-current={here("/notifications")}>
              <Bell size={22} weight="bold" aria-hidden="true" /><span className="visually-hidden">Notifications</span><Count n={viewer.unreadNotifications} what="unread" />
            </Link>
            <Link className="btn-icon keep" href={`/people/${viewer.id}`}><Avatar person={viewer} /><span className="visually-hidden">Your profile</span></Link>
          </nav>
        </div>
      </header>
      <div id="content" tabIndex={-1}>{children}</div>
      <nav className="tabs-bottom" aria-label="Main, bottom">
        <Link href="/" aria-current={here("/")}><SquaresFour size={23} weight="bold" aria-hidden="true" />Browse</Link>
        <Link href="/saved" aria-current={here("/saved")}><Heart size={23} weight="bold" aria-hidden="true" />Saved</Link>
        <Link href="/sell" aria-current={here("/sell")}><Plus size={23} weight="bold" aria-hidden="true" />Sell</Link>
        <Link href="/activity" aria-current={here("/activity")}><Handshake size={23} weight="bold" aria-hidden="true" />Activity</Link>
        <Link href="/messages" aria-current={here("/messages")}><ChatCircle size={23} weight="bold" aria-hidden="true" />Messages<Count n={viewer.unreadMessages} what="unread" /></Link>
      </nav>
    </ToastProvider>
  );
}
