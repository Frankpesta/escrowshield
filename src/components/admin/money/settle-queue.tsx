"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { StatusPill, MonoValue } from "@/components/app/tx/bits";
import { timeAgo } from "@/components/admin/kyc/kyc-shared";
import { cn } from "@/lib/utils";
import { Amount, Card, Empty, Facts, Loading, PageHeader, Tag, usd } from "./shared";
import { SettlePanel } from "./settle-panel";

type Q = FunctionReturnType<typeof api.adminSettlements.queue>;
type Row = Q["release"][number];
type Tab = "release" | "refund" | "underpaid" | "disputed" | "held";

const TABS: { key: Tab; label: string; empty: string }[] = [
  { key: "release", label: "Ready to release", empty: "No accepted deals waiting for payout." },
  { key: "refund", label: "Refunds due", empty: "No buyer cancellations waiting for a refund." },
  { key: "disputed", label: "Disputed", empty: "No disputes need a money decision." },
  { key: "underpaid", label: "Underpaid", empty: "No underpaid deals." },
  { key: "held", label: "On hold", empty: "No deals on hold." },
];

export function SettleQueue() {
  const data = useAuthedQuery(api.adminSettlements.queue);
  const [tab, setTab] = useState<Tab>("release");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Release & refunds"
        description="Decide each settlement, send it from the company wallet, then record the transaction hash. Oldest first."
      />
      <div role="tablist" aria-label="Queue" className="flex flex-wrap gap-1 rounded-lg border bg-white p-1">
        {TABS.map((t) => {
          const n = data?.[t.key].length ?? 0;
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium", tab === t.key ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900")}
            >
              {t.label}
              {n > 0 && <span className={cn("ml-2 rounded-full px-1.5 text-[11px]", tab === t.key ? "bg-emerald-400 text-navy-950" : "bg-muted text-navy-900")}>{n}</span>}
            </button>
          );
        })}
      </div>

      {data === undefined ? (
        <Loading />
      ) : tab === "held" ? (
        <Card>
          {data.held.length === 0 ? (
            <Empty>{TABS.find((t) => t.key === "held")!.empty}</Empty>
          ) : (
            <ul className="divide-y">
              {data.held.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <Link href={`/admin/transactions/view?id=${h.id}`} className="font-medium text-navy-900 hover:underline">
                      {h.ref} · {h.title}
                    </Link>
                    <p className="text-muted-foreground">{h.holdReason}</p>
                  </div>
                  <span className="text-muted-foreground">
                    was {h.statusBeforeHold?.replace(/_/g, " ")} · {timeAgo(h.since)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : data[tab].length === 0 ? (
        <Card>
          <Empty>{TABS.find((t) => t.key === tab)!.empty}</Empty>
        </Card>
      ) : (
        <div className="space-y-4">
          {data[tab].map((r) => (
            <DealCard key={r.id} r={r} />
          ))}
        </div>
      )}
    </div>
  );
}

function DealCard({ r }: { r: Row }) {
  const sym = r.asset.symbol;
  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/transactions/view?id=${r.id}`} className="hover:underline">
            {r.ref}
          </Link>
          <StatusPill status={r.status} />
          {r.flags.includes("overpaid") && <Tag tone="warning">Overpaid</Tag>}
          {r.refundDue && <Tag tone="danger">Buyer cancelled</Tag>}
        </span>
      }
      description={r.title}
      actions={<span className="text-sm text-muted-foreground">waiting {timeAgo(r.waitingSince)}</span>}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Facts
          items={[
            ["Price", usd(r.priceUsdCents)],
            ["Received", <Amount key="r" value={r.received} symbol={sym} />],
            ["Due at quote", <Amount key="d" value={r.due} symbol={sym} />],
            ["Seller", `@${r.seller?.username ?? "?"}`],
            ["Seller wallet", r.sellerPayoutAddress ? <MonoValue value={r.sellerPayoutAddress} /> : <Tag tone="danger">Missing</Tag>],
            ["Buyer", `@${r.buyer?.username ?? "?"}`],
            ["Buyer refund wallet", r.buyerRefundAddress ? <MonoValue value={r.buyerRefundAddress} /> : <Tag tone="danger">Missing</Tag>],
            ...(r.cancelRequest ? ([["Cancel reason", r.cancelRequest.reason]] as [string, React.ReactNode][]) : []),
          ]}
        />
        <SettlePanel
          txId={r.id}
          symbol={sym}
          network={r.asset.network}
          kinds={r.kinds}
          preview={r.preview}
          settlements={r.settlements}
          canCancel={r.settlements.length > 0 && r.settlements.every((s) => s.status === "pending")}
        />
      </div>
    </Card>
  );
}
