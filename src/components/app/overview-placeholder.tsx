"use client";

import Link from "next/link";
import { BadgeCheck, FileSignature, HandCoins, PackageCheck } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

const STEPS = [
  { icon: FileSignature, title: "Agree the terms", body: "Set the item, the price in USD and the crypto you'll use. Invite the other side by email." },
  { icon: HandCoins, title: "Buyer pays EscrowShield", body: "The buyer pays the live crypto amount. Our team confirms it before the seller is told to deliver." },
  { icon: PackageCheck, title: "Deliver, accept, get paid", body: "The seller delivers. Once the buyer accepts, our team releases the payment to the seller's EscrowShield balance, ready to withdraw." },
];

/** Overview empty state (§5 screen 1). Live KPIs and action cards arrive in Milestone 4. */
export function OverviewPlaceholder() {
  const me = useAuthedQuery(api.users.me);
  if (!me) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  const ready = me.kycStatus === "approved";
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Welcome, {me.displayName ?? me.username}</h1>
        <p className="mt-1 text-muted-foreground">You don&apos;t have any transactions yet.</p>
      </div>
      <section className="rounded-2xl border bg-white p-6 lg:p-8">
        <h2 className="text-lg font-semibold text-navy-900">How a deal works</h2>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-xl bg-surface p-5">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <s.icon className="size-5" />
                </span>
                <span className="font-mono text-xs text-muted-foreground">Step {i + 1}</span>
              </div>
              <h3 className="mt-4 font-semibold text-navy-900">{s.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {ready ? (
            <Button asChild size="lg">
              <Link href="/app/transactions/new">Create your first transaction</Link>
            </Button>
          ) : (
            <>
              <Button asChild size="lg">
                <Link href="/app/verification">
                  <BadgeCheck className="size-4" /> Verify your identity first
                </Link>
              </Button>
              <p className="text-sm text-muted-foreground">Every trader is verified by our team before trading.</p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
