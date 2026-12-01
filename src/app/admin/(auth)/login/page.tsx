import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Admin sign in", robots: { index: false } };

export default function AdminLoginPage() {
  return (
    <AuthShell variant="admin" title="Admin sign in" subtitle="Admin sessions end after 30 minutes of inactivity.">
      <Suspense>
        <LoginForm kind="admin" />
      </Suspense>
    </AuthShell>
  );
}
