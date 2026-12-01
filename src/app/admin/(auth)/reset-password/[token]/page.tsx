import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/password-reset-forms";

export const metadata: Metadata = { title: "Reset admin password", robots: { index: false } };

export default function AdminResetPasswordPage() {
  return (
    <AuthShell variant="admin" title="Choose a new password">
      <Suspense>
        <ResetPasswordForm kind="admin" />
      </Suspense>
    </AuthShell>
  );
}
