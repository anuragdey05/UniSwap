import type { Metadata } from "next";
import { NotificationList } from "@/components/account/notification-list";
import { getNotifications } from "@/lib/market/queries";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  return <main className="main narrow"><NotificationList initial={await getNotifications()} /></main>;
}
