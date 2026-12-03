import { NotificationsPage } from "@/components/app/notifications-page";

export const metadata = { title: "Notifications" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function Page() {
  return <NotificationsPage />;
}
