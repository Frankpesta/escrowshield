"use client";

import Link from "next/link";
import { ArrowRight, BadgeCheck, Banknote, OctagonPause, Receipt, Scale, ShieldCheck, Undo2, Wrench } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { timeAgo } from "@/components/admin/kyc/kyc-shared";
import { cn } from "@/lib/utils";
import { Loading, PageHeader } from "./shared";

export function AdminOverview() {
  const o = useAuthedQuery(api.adminReports.overview);

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="What needs the team's attention now." />
      {o && (o.kill.pauseNewDeals || o.kill.maintenance) && (
        <Link href="/admin/settings" className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 hover:bg-red-100">
          {o.kill.maintenance ? <Wrench className="size-5" /> : <OctagonPause className="size-5" />}
          <span className="font-medium">{o.kill.maintenance ? "Maintenance mode is ON: deal actions are frozen." : "New deals are paused."}</span>
          <ArrowRight className="ml-auto size-4" />
        </Link>
      )}
      {o === undefined ? (
        <Loading rows={3} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Tile href="/admin/payments" icon={Receipt} label="Payments to verify" value={o.payments.waiting} sub={o.payments.oldest ? `oldest ${timeAgo(o.payments.oldest)}` : "Queue clear"} urgent={o.payments.waiting > 0} />
          <Tile href="/admin/queue" icon={Banknote} label="Ready to release" value={o.queue.release} sub={o.queue.oldest ? `oldest ${timeAgo(o.queue.oldest)}` : "Nothing waiting"} urgent={o.queue.release > 0} />
          <Tile href="/admin/queue" icon={Undo2} label="Refunds due" value={o.queue.refunds} sub={`${o.payments.underpaid} underpaid deals`} urgent={o.queue.refunds > 0} />
          <Tile href="/admin/queue" icon={Scale} label="Disputes" value={o.queue.disputed} sub={`${o.queue.held} on hold`} urgent={o.queue.disputed > 0} />
          <Tile href="/admin/settlements" icon={ShieldCheck} label="Prepared, not sent" value={o.queue.pendingSettlements} sub="Send, then mark paid" urgent={o.queue.pendingSettlements > 0} />
          <Tile href="/admin/kyc" icon={BadgeCheck} label="KYC reviews" value={o.kycPending} sub={`${o.activeDeals} deals in progress`} urgent={o.kycPending > 0} />
        </div>
      )}
    </div>
  );
}

function Tile({ href, icon: Icon, label, value, sub, urgent }: { href: string; icon: LucideIcon; label: string; value: number; sub: string; urgent: boolean }) {
  return (
    <Link href={href} className="group rounded-xl border bg-white p-5 transition-shadow hover:shadow-md">
      <div className="flex items-center justify-between">
        <span className={cn("flex size-10 items-center justify-center rounded-lg", urgent ? "bg-emerald-100 text-emerald-700" : "bg-muted text-muted-foreground")}>
          <Icon className="size-5" />
        </span>
        <ArrowRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
      <p className="mt-4 text-3xl font-bold text-navy-900 tabular-nums">{value}</p>
      <p className="font-medium text-navy-900">{label}</p>
      <p className="text-sm text-muted-foreground">{sub}</p>
    </Link>
  );
}
