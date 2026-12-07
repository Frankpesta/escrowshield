"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, BadgeCheck, FileText, Star } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { CATEGORY_LABELS } from "../../../../convex/lib/txRules";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUsdCents, networkShort } from "@/lib/format";
import { fmtDate, fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";
import { MonoValue, StatusPill } from "./bits";
import { ContextPanel, type Detail } from "./tx-panels";
import { CancelDialog, DisputeDialog, RequestCancelDialog } from "./tx-dialogs";
import { TxChat } from "./tx-chat";

const STAGES = ["Terms", "Payment", "Delivery", "Acceptance", "Payout"] as const;
/** Two-sided swap: the seller deposits instead of delivering; both sides are then released. */
const SWAP_STAGES = ["Terms", "Payment", "Seller deposit", "Both confirmed", "Released"] as const;

function stageOf(status: Detail["status"]): number {
  switch (status) {
    case "draft":
    case "pending_acceptance":
    case "negotiating":
      return 0;
    case "awaiting_payment":
    case "payment_submitted":
    case "underpaid":
      return 1;
    case "funded":
      return 2;
    case "delivered":
      return 3;
    case "accepted":
    case "disputed":
    case "on_hold":
      return 4;
    case "completed":
    case "refunded":
      return 5;
    default:
      return -1;
  }
}

const EVENT_LABELS: Record<string, string> = {
  created: "created the draft",
  send: "sent the invite",
  joined: "joined the deal",
  counter: "proposed new terms",
  accept_terms: "accepted the terms. Terms and wallets locked",
  decline: "declined the deal",
  cancel: "cancelled the deal",
  expire_invite: "The invite expired",
  expire_payment: "The payment window closed",
  quote: "Payment quote issued",
  submit_payment: "reported the payment",
  submit_topup: "reported a top-up payment",
  payment_confirmed: "confirmed the payment",
  payment_underpaid: "recorded a partial payment",
  payment_not_found: "couldn't find the payment",
  deliver: "marked the item as delivered",
  swap_deposit_submitted: "reported the swap deposit",
  swap_deposit_partial: "recorded part of the swap deposit",
  swap_deposit_confirmed: "confirmed the swap deposit. Both sides are in escrow",
  accept_delivery: "accepted the delivery",
  dispute: "opened a dispute",
  cancel_requested: "cancelled after a missed delivery",
  hold: "put the deal on hold",
  release_hold: "released the hold",
  mark_released: "released the payment to the balance",
  mark_refunded: "refunded the payment to the balance",
  settlement_prepared: "is preparing the settlement",
  settlement_cancelled: "withdrew the settlement decision",
  settlement_paid: "sent part of the settlement",
};

export function TxDetail() {
  const { id } = useParams<{ id: string }>();
  const d = useAuthedQuery(api.transactions.get, { id: id as Id<"transactions"> });
  const [dialog, setDialog] = useState<"cancel" | "dispute" | "requestCancel" | null>(null);

  if (d === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }
  if (d === null) {
    return (
      <div className="rounded-2xl border bg-white p-10 text-center">
        <h1 className="text-xl font-semibold text-navy-900">Transaction not found</h1>
        <p className="mt-2 text-muted-foreground">It doesn&apos;t exist, or you&apos;re not a party to it.</p>
        <Button asChild className="mt-4">
          <Link href="/app/transactions">All transactions</Link>
        </Button>
      </div>
    );
  }

  const txId = d.id as Id<"transactions">;
  const stage = stageOf(d.status);

  return (
    <div className="space-y-6">
      <Link href="/app/transactions" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-navy-900">
        <ArrowLeft className="size-4" /> Transactions
      </Link>

      <header className="rounded-2xl border bg-white p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono font-semibold text-navy-900">{d.ref}</span>
          <span>·</span>
          <span>{CATEGORY_LABELS[d.terms.category]}</span>
          <StatusPill status={d.status} className="ml-1" />
          {(d.status === "completed" || d.status === "refunded") && (
            <Link href={`/app/transactions/${id}/receipt`} className="ml-auto inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline">
              <FileText className="size-3.5" /> Receipt
            </Link>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold break-words text-navy-900">{d.terms.title || "Untitled draft"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              You are the <strong className="text-navy-900">{d.role}</strong>
              {d.other ? (
                <>
                  {" "}· {d.role === "buyer" ? "seller" : "buyer"}{" "}
                  <Link href={`/u/${d.other.username}`} className="font-medium text-emerald-700 hover:underline">
                    @{d.other.username}
                  </Link>
                </>
              ) : null}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">{d.role === "buyer" ? "You pay" : "You receive"}</p>
            <p className="text-2xl font-bold text-navy-900">{formatUsdCents(d.terms.priceUsdCents)}</p>
            {d.asset && (
              <p className="text-xs text-muted-foreground">
                in {d.asset.symbol} · {networkShort(d.asset.network)}
              </p>
            )}
          </div>
        </div>
        {stage >= 0 && (
          <ol className="mt-6 grid grid-cols-5 gap-2" aria-label="Deal progress">
            {(d.terms.category === "crypto_swap" ? SWAP_STAGES : STAGES).map((s, i) => (
              <li key={s}>
                <div className={cn("h-1.5 rounded-full", i < stage ? "bg-emerald-500" : i === stage ? (d.status === "disputed" ? "bg-red-500" : "bg-navy-900") : "bg-muted")} />
                <p className={cn("mt-1.5 text-[11px] sm:text-xs", i === stage ? "font-semibold text-navy-900" : "text-muted-foreground")}>{s}</p>
              </li>
            ))}
          </ol>
        )}
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <ContextPanel d={d} />
          {d.actions.includes("chat") && d.other && <TxChat txId={txId} otherName={d.other.username} />}
          <Timeline d={d} />
        </div>

        <aside className="space-y-6">
          <TermsCard d={d} />
          {d.other && <PartyCard p={d.other} role={d.role === "buyer" ? "Seller" : "Buyer"} />}
          {d.lockedAddresses && d.asset && (d.lockedAddresses.sellerPayout || d.lockedAddresses.buyerRefund) && (
            <section className="rounded-2xl border bg-white p-5 text-sm">
              <h2 className="font-semibold text-navy-900">Locked wallets</h2>
              <p className="mt-3 text-xs text-muted-foreground">Seller payout</p>
              {d.lockedAddresses.sellerPayout && <MonoValue value={d.lockedAddresses.sellerPayout} />}
              <p className="mt-3 text-xs text-muted-foreground">Buyer refund</p>
              {d.lockedAddresses.buyerRefund && <MonoValue value={d.lockedAddresses.buyerRefund} />}
            </section>
          )}
          {(d.actions.includes("cancel") || d.actions.includes("dispute") || d.actions.includes("request_cancel")) && (
            <section className="space-y-2 rounded-2xl border bg-white p-5 text-sm">
              <h2 className="font-semibold text-navy-900">Need to stop?</h2>
              {d.actions.includes("request_cancel") && (
                <Button variant="outline" className="w-full" onClick={() => setDialog("requestCancel")}>
                  Cancel: seller didn&apos;t deliver
                </Button>
              )}
              {d.actions.includes("dispute") && (
                <Button variant="outline" className="w-full border-red-200 text-red-700 hover:bg-red-50" onClick={() => setDialog("dispute")}>
                  Open a dispute
                </Button>
              )}
              {d.actions.includes("cancel") && (
                <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => setDialog("cancel")}>
                  Cancel deal
                </Button>
              )}
              <p className="text-xs text-muted-foreground">
                Questions? <Link href={`/app/help?tx=${d.ref}`} className="text-emerald-700 hover:underline">Contact support</Link> with reference {d.ref}.
              </p>
            </section>
          )}
        </aside>
      </div>

      <CancelDialog open={dialog === "cancel"} onOpenChange={(o) => setDialog(o ? "cancel" : null)} txId={txId} />
      <DisputeDialog open={dialog === "dispute"} onOpenChange={(o) => setDialog(o ? "dispute" : null)} txId={txId} />
      <RequestCancelDialog open={dialog === "requestCancel"} onOpenChange={(o) => setDialog(o ? "requestCancel" : null)} txId={txId} />
    </div>
  );
}

function TermsCard({ d }: { d: Detail }) {
  const rows: [string, string][] = [
    ["Price", formatUsdCents(d.terms.priceUsdCents)],
    ["Paid in", d.asset ? `${d.asset.symbol} · ${d.asset.network}` : d.terms.assetKey],
    ["Delivery window", `${d.terms.deliveryWindowDays} days after payment`],
  ];
  if (d.terms.swapDetails) rows.push(["Seller deposits", `${d.terms.swapDetails.amount} ${d.terms.swapDetails.assetSymbol} on ${d.terms.swapDetails.network}`]);
  return (
    <section className="rounded-2xl border bg-white p-5 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-navy-900">Terms</h2>
        {d.currentVersion && <span className="text-xs text-muted-foreground">Version {d.currentVersion.version}</span>}
      </div>
      <dl className="mt-3 space-y-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-right font-medium text-navy-900">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs font-medium text-muted-foreground">Description</p>
      <p className="mt-1 whitespace-pre-wrap text-slate-700">{d.terms.description || "—"}</p>
      {d.versions.length > 1 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-xs font-medium text-emerald-700">Version history ({d.versions.length})</summary>
          <ul className="mt-2 space-y-1 text-xs">
            {d.versions.map((v) => (
              <li key={v.version}>
                v{v.version} by {v.byMe ? "you" : "them"} · {fmtDateTime(v.at)} · {v.status}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function PartyCard({ p, role }: { p: NonNullable<Detail["other"]>; role: string }) {
  return (
    <section className="rounded-2xl border bg-white p-5 text-sm">
      <h2 className="font-semibold text-navy-900">{role}</h2>
      <div className="mt-3 flex items-center gap-2">
        <Link href={`/u/${p.username}`} className="font-medium text-emerald-700 hover:underline">
          @{p.username}
        </Link>
        {p.verified && (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
            <BadgeCheck className="size-3.5" /> Verified
          </span>
        )}
      </div>
      <dl className="mt-2 space-y-1 text-muted-foreground">
        <div>Member since {fmtDate(p.memberSince)}</div>
        <div>{p.completedCount} completed deals</div>
        <div className="flex items-center gap-1">
          <Star className="size-3.5 fill-amber-400 text-amber-400" /> {p.ratingCount ? `${p.ratingAvg.toFixed(1)} (${p.ratingCount})` : "No ratings yet"}
        </div>
      </dl>
    </section>
  );
}

function Timeline({ d }: { d: Detail }) {
  const events = [...d.events].reverse();
  return (
    <section className="rounded-2xl border bg-white p-6">
      <h2 className="font-semibold text-navy-900">Activity</h2>
      <ol className="mt-4 space-y-3 border-l pl-5">
        {events.map((e) => {
          const label = EVENT_LABELS[e.type] ?? e.type.replace(/_/g, " ");
          const actorFirst = e.actor !== "system" && !label.startsWith("The") && !label.startsWith("Payment");
          const reason = e.data && typeof e.data === "object" && "reason" in e.data ? String((e.data as { reason?: string }).reason ?? "") : "";
          return (
            <li key={e.id} className="relative text-sm">
              <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-white bg-emerald-500 ring-1 ring-emerald-500" />
              <p>
                {actorFirst ? (
                  <>
                    <strong className="text-navy-900">{e.actor === "you" ? "You" : e.actor}</strong> {label}
                  </>
                ) : (
                  label
                )}
                {reason && <span className="text-muted-foreground">: &ldquo;{reason}&rdquo;</span>}
              </p>
              <p className="text-xs text-muted-foreground">{fmtDateTime(e.at)}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
