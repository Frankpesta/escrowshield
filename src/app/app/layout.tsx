import type { Metadata } from "next";
import { ConvexAuthProvider } from "@/components/providers/convex-auth-provider";
import { AppShell } from "@/components/shell/app-shell";

export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s · EscrowShield" },
  robots: { index: false, follow: false },
};

/**
 * The dashboard is client-rendered behind the session and the KYC gate (which holds
 * pages back until the user loads), so its segments opt out of instant validation.
 */
export const instant = false;

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <ConvexAuthProvider kind="user">
      <AppShell>{children}</AppShell>
    </ConvexAuthProvider>
  );
}
