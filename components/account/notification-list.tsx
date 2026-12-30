"use client";

import Link from "next/link";
import { whenShort } from "@/lib/format";
import { markNotificationsRead } from "@/lib/market/actions";
import { useLiveNotifications } from "@/lib/market/live";
import type { Notification } from "@/lib/market/types";
import { Blank } from "@/components/ui/bits";
import { useSubmit } from "@/components/ui/use-submit";

export function NotificationList({ initial }: { initial: Notification[] }) {
  const notifications = useLiveNotifications(initial);
  const { pending, error, submit } = useSubmit();
  return (
    <>
      <div className="page-head">
        <h1>Notifications</h1>
        {notifications.some((n) => !n.read) && <button type="button" className="btn" disabled={pending} onClick={() => submit(() => markNotificationsRead())}>Mark all as read</button>}
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      {notifications.length ? (
        <ul className="notes">
          {notifications.map((n) => (
            <li key={n.id}><Link href={n.href} className={n.read ? undefined : "new"}>{!n.read && <span className="visually-hidden">Unread: </span>}{n.text}<time dateTime={n.createdAt}>{whenShort(n.createdAt)}</time></Link></li>
          ))}
        </ul>
      ) : <Blank title="Nothing new">We&apos;ll tell you here when someone bids, makes an offer or outbids you.</Blank>}
    </>
  );
}
