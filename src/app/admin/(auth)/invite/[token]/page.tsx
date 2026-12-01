import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { AdminInviteForm } from "@/components/auth/admin-invite-form";

export const metadata: Metadata = { title: "Activate admin account", robots: { index: false } };

export default function AdminInvitePage() {
  return (
    <AuthShell variant="admin" title="Activate your admin account" subtitle="Choose a username and a strong password.">
      <Suspense>
        <AdminInviteForm />
      </Suspense>
    </AuthShell>
  );
}
