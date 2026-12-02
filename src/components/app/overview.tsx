"use client";

import Link from "next/link";
import { ArrowRight, Clock, Hourglass, Lock, Star } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUsdCents } from "@/lib/format";
import { assetShort, fmtDate } from "@/lib/tx-format";
import { Countdown, StatusPill } from "./tx/bits";
import { OverviewPlaceholder } from "./overview-placeholder";

const TASKS: Record<string, string> = {
  pending_acceptance: "Review the terms",
  negotiating: "Respond to the counter-offer",
  awaiting_payment: "Pay now",
  underpaid: "Top up your payment",
  funded: "Deliver now",
  delivered: "Check and accept the delivery",
};

/** Overview (§5 screen 1). Unverified users and users without deals get the explainer. */
export function Overview() {
  const me = useAuthedQuery(api.users.me);
  const verified = me?.kycStatus === "approved";
  const data = useAuthedQuery(api.transactions.overview, verified ? {} : "skip");
  if (!me || (verified && data === undefined)) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  if (!verified || !data || (data.recent.length === 0 && data.actionItems.length === 0)) return <OverviewPlaceholder />;

  const kpis = [
    { icon: Lock, label: "Held in escrow for you", value: formatUsdCents(data.heldForYouUsdCents), hint: "≈ USD, as a seller" },
    { icon: Clock, label: "Needs your action", value: String(data.needsAction), hint: `${data.activeCount} active deals` },
    { icon: Hourglass, label: "Payouts processing", value: String(data.payoutsProcessing), hint: "Accepted, awaiting payout" },
    { icon: Star, label: "Completed deals", value: String(data.completedCount), hint: data.ratingCount ? `${data.ratingAvg.toFixed(1)} rating (${data.ratingCount})` : "No ratings yet" },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Welcome back, {me.displayName ?? me.username}</h1>
        <p className="mt-1 text-muted-foreground">
          {data.needsAction === 0 ? "Nothing needs you right now." : `${data.needsAction} transaction${data.needsAction === 1 ? " needs" : "s need"} you.`}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border bg-white p-5">
            <k.icon className="size-5 text-emerald-700" />
            <p className="mt-3 text-2xl font-bold text-navy-900">{k.value}</p>
            <p className="text-sm font-medium text-navy-900">{k.label}</p>
            <p className="text-xs text-muted-foreground">{k.hint}</p>
          </div>
        ))}
      </div>

      {data.actionItems.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold text-navy-900">Your next steps</h2>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {data.actionItems.map((a) => (
              <div key={a.id} className="flex flex-col rounded-2xl border bg-white p-5">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-mono">{a.ref}</span>
                  <StatusPill status={a.status} />
                </div>
                <p className="mt-2 truncate font-semibold text-navy-900">{a.title}</p>
                <p className="text-sm text-muted-foreground">
                  {formatUsdCents(a.priceUsdCents)} · {assetShort(a.assetKey)} · you&apos;re the {a.role}
                </p>
                <div className="mt-4 flex items-center justify-between gap-2">
                  {a.deadline ? (
                    <span className="text-xs text-muted-foreground">
                      Due in <Countdown to={a.deadline} />
                    </span>
                  ) : (
                    <span />
                  )}
                  <Button asChild size="sm">
                    <Link href={`/app/transactions/${a.id}`}>
                      {TASKS[a.status] ?? "Open"} <ArrowRight className="size-4" />
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-2xl border bg-white">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="font-semibold text-navy-900">Recent transactions</h2>
          <Link href="/app/transactions?tab=active" className="text-sm font-medium text-emerald-700 hover:underline">
            View all
          </Link>
        </div>
        <ul className="divide-y">
          {data.recent.map((r) => (
            <li key={r.id}>
              <Link href={`/app/transactions/${r.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-navy-900">{r.title}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{r.ref}</span> · {r.role} · updated {fmtDate(r.updatedAt)}
                  </p>
                </div>
                <span className="hidden text-sm font-medium sm:block">{formatUsdCents(r.priceUsdCents)}</span>
                <StatusPill status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
