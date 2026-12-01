import type { Metadata } from "next";
import { ConvexAuthProvider } from "@/components/providers/convex-auth-provider";
import { AdminShell } from "@/components/shell/admin-shell";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · EscrowShield Admin" },
  robots: { index: false, follow: false },
};

export default function AdminConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <ConvexAuthProvider kind="admin">
      <AdminShell>{children}</AdminShell>
    </ConvexAuthProvider>
  );
}
