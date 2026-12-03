"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeCheck, Clock, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/** /app screens usable before KYC approval (plan §3). Everything else is gated. */
const OPEN_PATHS = ["/app/verification", "/app/settings", "/app/help", "/app/invite", "/app/limits", "/app/notifications"];

export function isKycOpenPath(pathname: string) {
  return pathname === "/app" || OPEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

type Me = { kycStatus: "none" | "pending" | "approved" | "rejected"; emailVerified: boolean; email: string };

/**
 * UI half of the KYC gate. The real enforcement is server-side (`requireKyc` on every
 * deal and wallet function); this only avoids showing screens that would fail.
 */
export function KycGate({ me, pathname, children }: { me: Me | null | undefined; pathname: string; children: ReactNode }) {
  if (isKycOpenPath(pathname)) return <>{children}</>;
  if (!me) return null; // loading: render nothing rather than flash gated content
  if (me.kycStatus === "approved") return <>{children}</>;

  const pending = me.kycStatus === "pending";
  const Icon = pending ? Clock : me.kycStatus === "rejected" ? ShieldAlert : BadgeCheck;
  return (
    <section className="mx-auto max-w-xl rounded-2xl border bg-white p-8 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-navy-50 text-navy-700">
        <Icon className="size-6" />
      </span>
      <h1 className="mt-4 text-xl font-semibold text-navy-900">
        {pending ? "Almost there" : "Verify your identity to continue"}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {pending
          ? "This screen unlocks once our team approves your identity documents. We'll email you as soon as it's done."
          : me.kycStatus === "rejected"
            ? "Your last verification wasn't approved. Resubmit your documents to unlock transactions and wallets."
            : "Transactions, payout wallets and disputes are available to verified traders only. It takes a few minutes to submit."}
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Button asChild variant="outline">
          <Link href="/app">Back to overview</Link>
        </Button>
        {!pending && (
          <Button asChild>
            <Link href={me.emailVerified ? "/app/verification" : `/verify-email?email=${encodeURIComponent(me.email)}`}>
              {me.emailVerified ? "Verify identity" : "Verify email"}
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
