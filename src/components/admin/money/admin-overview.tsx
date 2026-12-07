"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Banknote, BadgeCheck, Coins, Landmark, OctagonPause, Receipt, Rocket, Scale, ShieldCheck, Undo2, Wrench } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { StatusPill } from "@/components/app/tx/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { timeAgo } from "@/components/admin/kyc/kyc-shared";
import { assetShort } from "@/lib/tx-format";
import { cn } from "@/lib/utils";
import { AreaChart, BarList, fmtUsdCompact, fmtUsdFull, StatTile } from "../charts";
import { Card, Loading, PageHeader } from "./shared";

type Days = 7 | 30 | 90;
/** Short admin names for pipeline stages (the user-facing labels are longer). */
const STAGE: Record<string, string> = {
  pending_acceptance: "Invite sent",
  negotiating: "Negotiating",
  awaiting_payment: "Awaiting payment",
  payment_submitted: "Verifying payment",
  underpaid: "Underpaid",
  funded: "Funded",
  delivered: "Delivered",
  accepted: "Accepted",
  disputed: "Disputed",
  on_hold: "On hold",
};
type Dash = FunctionReturnType<typeof api.adminReports.dashboard>;
const RANGES: { days: Days; label: string }[] = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

/** How each timeline event reads in the admin feed. */
const EVENT_TEXT: Record<string, string> = {
  created: "created a draft",
  send: "sent a deal invite",
  joined: "joined the deal",
  counter: "proposed new terms",
  accept_terms: "accepted the terms",
  decline: "declined the deal",
  cancel: "cancelled the deal",
  expire_invite: "invite expired",
  expire_payment: "payment window closed",
  submit_payment: "reported a payment",
  submit_topup: "reported a top-up",
  payment_confirmed: "confirmed the payment",
  payment_underpaid: "recorded an underpayment",
  payment_not_found: "marked the payment not found",
  deliver: "marked it delivered",
  swap_deposit_submitted: "reported a swap deposit",
  swap_deposit_partial: "recorded part of a swap deposit",
  swap_deposit_confirmed: "confirmed a swap deposit",
  accept_delivery: "accepted the delivery",
  dispute: "opened a dispute",
  cancel_requested: "cancelled after a missed delivery",
  hold: "put the deal on hold",
  release_hold: "released the hold",
  mark_released: "released the payment",
  mark_refunded: "refunded the payment",
  settlement_prepared: "prepared a settlement",
  settlement_cancelled: "withdrew a settlement",
  settlement_paid: "sent part of a settlement",
  message: "sent a message",
};

/** Keep the last result while a new range loads, so the frame doesn't jump. */
function useLatest<T>(value: T | undefined): { data: T | undefined; stale: boolean } {
  const [last, setLast] = useState<T | undefined>(value);
  if (value !== undefined && value !== last) setLast(value);
  return { data: value ?? last, stale: value === undefined && last !== undefined };
}

export function AdminOverview() {
  const [days, setDays] = useState<Days>(30);
  const tzOffsetMinutes = useMemo(() => -new Date().getTimezoneOffset(), []);
  const o = useAuthedQuery(api.adminReports.overview);
  const { data: d, stale } = useLatest(useAuthedQuery(api.adminReports.dashboard, { days, tzOffsetMinutes }));

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="Platform activity and what needs the team's attention now." />

      {o && (o.kill.pauseNewDeals || o.kill.maintenance) && (
        <Link href="/admin/settings" className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 hover:bg-red-100">
          {o.kill.maintenance ? <Wrench className="size-5" /> : <OctagonPause className="size-5" />}
          <span className="font-medium">{o.kill.maintenance ? "Maintenance mode is ON: deal actions are frozen." : "New deals are paused."}</span>
          <ArrowRight className="ml-auto size-4" />
        </Link>
      )}

      {/* Needs attention: the work queues, compact. */}
      {o === undefined ? (
        <Loading rows={1} />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Queue href="/admin/payments" icon={Receipt} label="Payments to verify" value={o.payments.waiting} sub={o.payments.oldest ? `oldest ${timeAgo(o.payments.oldest)}` : "Clear"} />
          <Queue href="/admin/queue" icon={Banknote} label="Ready to release" value={o.queue.release} sub={o.queue.oldest ? `oldest ${timeAgo(o.queue.oldest)}` : "Clear"} />
          <Queue href="/admin/queue" icon={Undo2} label="Refunds due" value={o.queue.refunds} sub={`${o.payments.underpaid} underpaid`} />
          <Queue href="/admin/queue" icon={Scale} label="Disputes" value={o.queue.disputed} sub={`${o.queue.held} on hold`} />
          <Queue href="/admin/settlements" icon={ShieldCheck} label="To send" value={o.queue.pendingSettlements} sub="Prepared settlements" />
          <Queue href="/admin/kyc" icon={BadgeCheck} label="KYC reviews" value={o.kycPending} sub="Pending" />
        </div>
      )}

      {/* Filter row: scopes every stat and chart below. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-navy-900">Activity</h2>
        <div role="radiogroup" aria-label="Date range" className="inline-flex rounded-lg border bg-white p-1">
          {RANGES.map((r) => (
            <button
              key={r.days}
              role="radio"
              aria-checked={days === r.days}
              onClick={() => setDays(r.days)}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium", days === r.days ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900")}
            >
              Last {r.label}
            </button>
          ))}
        </div>
      </div>

      {d === undefined ? <Loading rows={3} /> : <Dashboard d={d} stale={stale} />}
    </div>
  );
}

function Dashboard({ d, stale }: { d: Dash; stale: boolean }) {
  const { current: c, previous: p } = d.kpis;
  const prevLabel = `previous ${d.range.days} days`;
  const series = d.series.map((s) => ({ x: s.day, y: s.fundedUsdCents, note: s.fundedCount ? `${s.fundedCount} deal${s.fundedCount > 1 ? "s" : ""}` : undefined }));
  const pipeline = d.pipeline.map((x) => ({ key: x.status, label: STAGE[x.status] ?? x.status, value: x.count, href: `/admin/transactions?status=${x.status}` }));
  const live = d.pipeline.reduce((s, x) => s + x.count, 0);

  return (
    <div className={cn("space-y-6 transition-opacity", stale && "opacity-60")}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Volume funded" value={fmtUsdCompact(c.fundedUsdCents)} current={c.fundedUsdCents} previous={p.fundedUsdCents} periodLabel={prevLabel} icon={<Landmark className="size-4" />} />
        <StatTile label="Fees earned" value={fmtUsdCompact(c.feesUsdCents)} current={c.feesUsdCents} previous={p.feesUsdCents} periodLabel={prevLabel} icon={<Coins className="size-4" />} footer={`${c.settled} deal${c.settled === 1 ? "" : "s"} settled`} />
        <StatTile label="Deals started" value={c.started.toLocaleString("en-US")} current={c.started} previous={p.started} periodLabel={prevLabel} icon={<Rocket className="size-4" />} />
        <StatTile label="Held in escrow now" value={fmtUsdCompact(d.kpis.heldUsdCents)} icon={<ShieldCheck className="size-4" />} footer="USD value of confirmed payments not yet settled" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card title="Funded volume per day" description="USD price of deals whose payment was confirmed, by day.">
          <AreaChart data={series} label="Funded volume per day" dim={stale} height={300} />
        </Card>
        <Card title="Live pipeline" description={`${live} deal${live === 1 ? "" : "s"} in progress, by status. Select one to see them.`}>
          <BarList items={pipeline} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card
          title="Recent transactions"
          actions={
            <Link href="/admin/transactions" className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:underline">
              View all <ArrowRight className="size-4" />
            </Link>
          }
          className="overflow-hidden [&>div]:p-0"
        >
          {d.recent.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">No deals yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Deal</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden 2xl:table-cell">Parties</TableHead>
                  <TableHead className="pr-5 text-right">Price</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.recent.map((r) => (
                  <TableRow key={r.id} className="relative">
                    <TableCell className="pl-5">
                      <Link href={`/admin/transactions/view?id=${r.id}`} className="font-medium text-navy-900 after:absolute after:inset-0">
                        {r.ref}
                      </Link>
                      <div className="max-w-[12rem] truncate text-xs text-muted-foreground">
                        {r.title} · {timeAgo(r.createdAt)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusPill status={r.status} />
                    </TableCell>
                    <TableCell className="hidden text-xs 2xl:table-cell">
                      <div className="max-w-[11rem] truncate">
                        <span className="text-muted-foreground">Seller</span> @{r.seller ?? "—"}
                      </div>
                      <div className="max-w-[11rem] truncate">
                        <span className="text-muted-foreground">Buyer</span> @{r.buyer ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <div className="font-medium tabular-nums">{fmtUsdFull(r.priceUsdCents)}</div>
                      <div className="text-xs whitespace-nowrap text-muted-foreground">{assetShort(r.assetKey)}</div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <Card title="Recent activity">
          {d.activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing yet.</p>
          ) : (
            <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-border">
              {d.activity.map((a) => (
                <li key={a.id} className="relative flex gap-3 pl-0 text-sm">
                  <span
                    className={cn(
                      "relative mt-1.5 size-[11px] shrink-0 rounded-full ring-2 ring-white",
                      a.actorType === "admin" ? "bg-emerald-600" : a.actorType === "system" ? "bg-slate-300" : "bg-navy-400",
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className="text-navy-900">
                      <span className="font-medium">{actorName(a)}</span>{" "}
                      {EVENT_TEXT[a.type] ?? a.type.replace(/_/g, " ")}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      <Link href={`/admin/transactions/view?id=${a.tx.id}`} className="font-medium hover:underline">
                        {a.tx.ref}
                      </Link>{" "}
                      · {a.tx.title} · {timeAgo(a.at)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}

function actorName(a: { actorType: string; actor: string | null }) {
  if (a.actorType === "system") return "System";
  if (a.actorType === "admin") return a.actor ? `Admin @${a.actor}` : "An admin";
  return a.actor ? `@${a.actor}` : "A user";
}

function Queue({ href, icon: Icon, label, value, sub }: { href: string; icon: LucideIcon; label: string; value: number; sub: string }) {
  const urgent = value > 0;
  return (
    <Link href={href} className={cn("group rounded-xl border bg-white p-4 transition-shadow hover:shadow-md", urgent && "border-emerald-200")}>
      <div className="flex items-center justify-between">
        <span className={cn("flex size-8 items-center justify-center rounded-lg", urgent ? "bg-emerald-100 text-emerald-700" : "bg-muted text-muted-foreground")}>
          <Icon className="size-4" />
        </span>
        <span className="font-heading text-2xl font-semibold text-navy-900">{value}</span>
      </div>
      <p className="mt-3 text-sm font-medium text-navy-900">{label}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </Link>
  );
}
