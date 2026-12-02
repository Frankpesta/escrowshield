import type { Metadata } from "next";
import { KeepNextLink } from "@/components/auth/keep-next-link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to see your transactions."
      footer={
        <>
          New to EscrowShield?{" "}
          <Suspense fallback={<span>Create an account</span>}>
            <KeepNextLink href="/signup" className="font-medium text-emerald-700 hover:underline">
              Create an account
            </KeepNextLink>
          </Suspense>
        </>
      }
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
