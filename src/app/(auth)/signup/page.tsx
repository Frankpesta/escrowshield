import type { Metadata } from "next";
import { KeepNextLink } from "@/components/auth/keep-next-link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = { title: "Create your account" };

export default function SignupPage() {
  return (
    <AuthShell
      title="Create your account"
      subtitle="Free to join. You only pay a fee when a deal goes through."
      footer={
        <>
          Already have an account?{" "}
          <Suspense fallback={<span>Log in</span>}>
            <KeepNextLink href="/login" className="font-medium text-emerald-700 hover:underline">
              Log in
            </KeepNextLink>
          </Suspense>
        </>
      }
    >
      <Suspense>
        <SignupForm />
      </Suspense>
    </AuthShell>
  );
}
