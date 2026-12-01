import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";

export const metadata: Metadata = { title: "Verify your email" };

export default function VerifyEmailPage() {
  return (
    <AuthShell title="Check your email" subtitle="We sent a 6-digit code to your inbox. It expires in 15 minutes.">
      <Suspense>
        <VerifyEmailForm />
      </Suspense>
    </AuthShell>
  );
}
