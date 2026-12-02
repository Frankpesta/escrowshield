"use client";

import Link from "next/link";
import { ChevronRight, Scale } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Countdown } from "@/components/app/tx/bits";
import { fmtDate } from "@/lib/tx-format";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  your_turn: "bg-amber-50 text-amber-900 ring-amber-200",
  their_turn: "bg-sky-50 text-sky-800 ring-sky-200",
  under_review: "bg-red-50 text-red-800 ring-red-200",
  deciding: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  resolved: "bg-slate-100 text-slate-700 ring-slate-200",
};
const OUTCOME: Record<string, string> = { release: "Released to seller", refund: "Refunded to buyer", split: "Split" };
const REASONS: Record<string, string> = { not_received: "Not received", not_as_described: "Not as described", access_revoked: "Access taken back", other: "Other" };

/** /app/disputes — the user's disputes with status and outcome (spec §5.6). */
export function DisputesList() {
  const rows = useAuthedQuery(api.disputes.mine);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Disputes</h1>
        <p className="mt-1 text-muted-foreground">While a deal is in dispute the funds stay locked. Our team reviews both sides and decides.</p>
      </div>
      <section className="overflow-hidden rounded-2xl border bg-white">
        {rows === undefined ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center text-sm text-muted-foreground">
            <Scale className="size-8" />
            <p>No disputes. We hope it stays that way.</p>
          </div>
        ) : (
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.id} className="relative flex items-center gap-4 px-5 py-4 hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <Link href={`/app/transactions/${r.txId}`} className="font-medium text-navy-900 after:absolute after:inset-0">
                    {r.ref} · {r.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {REASONS[r.reason] ?? r.reason} · {r.openedByMe ? "opened by you" : "opened by the other party"} · you&apos;re the {r.role} · {fmtDate(r.openedAt)}
                  </p>
                  {r.responseDeadline && (
                    <p className="mt-1 text-sm font-medium text-amber-800">
                      Respond within <Countdown to={r.responseDeadline} />
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", TONE[r.status])}>{r.statusLabel}</span>
                  {r.outcome && <span className="text-xs text-muted-foreground">{OUTCOME[r.outcome]}</span>}
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
