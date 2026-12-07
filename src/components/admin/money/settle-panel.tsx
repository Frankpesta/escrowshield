"use client";

import { useMutation } from "convex/react";
import { Banknote, CheckCircle2, ExternalLink, Scale, Undo2, XCircle } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { MonoValue } from "@/components/app/tx/bits";
import { cn } from "@/lib/utils";
import { Amount, FormDialog, Tag } from "./shared";

type Kind = "release" | "refund" | "split";
type Plan = { toSeller: string; toBuyer: string; overpayRefund: string; platformFee: string; swap?: { symbol: string; toBuyer: string; toSeller: string } | null };

export type SettlementRow = {
  id: Id<"settlements">;
  kind: string;
  label?: string;
  status: "pending" | "paid" | "cancelled";
  amount: string;
  /** The row's own coin (a swap settles in two). */
  symbol?: string;
  /** Legacy rows (before balances) were sent on-chain. */
  destination: string | null;
  destinationMemo: string | null;
  destinationUrl: string | null;
  recipientId: string | null;
  txHash: string | null;
  txUrl: string | null;
  networkFee: string | null;
  reason: string;
};

const KIND_LABEL: Record<string, string> = {
  release: "Seller's balance",
  refund: "Buyer's balance (refund)",
  split_release: "Split: seller's balance",
  split_refund: "Split: buyer's balance",
  overpay_refund: "Buyer's balance (overpayment)",
  swap_delivery: "Swap: coins to buyer's balance",
  swap_return: "Swap: coins back to seller's balance",
};

const DECISION = {
  release: { label: "Release to seller", icon: Banknote, cls: "bg-emerald-600 text-white hover:bg-emerald-700" },
  refund: { label: "Refund buyer", icon: Undo2, cls: "bg-navy-900 text-white hover:bg-navy-800" },
  split: { label: "Split", icon: Scale, cls: "border border-input bg-white text-navy-900 hover:bg-muted" },
} as const;

/**
 * Decide (prepare) and credit a deal's settlement. Amounts come from the server; crediting
 * puts them in the parties' in-app balances (money model v3). Crypto leaves the company
 * wallet only when a withdrawal is approved.
 */
export function SettlePanel({
  txId,
  symbol,
  network,
  kinds,
  preview,
  settlements,
  canCancel,
}: {
  txId: Id<"transactions">;
  symbol: string;
  network: string;
  kinds: Kind[];
  preview: Partial<Record<Kind, Plan>>;
  settlements: SettlementRow[];
  canCancel: boolean;
}) {
  const prepare = useMutation(api.adminSettlements.prepare);
  const cancel = useMutation(api.adminSettlements.cancelPrepared);
  const credit = useMutation(api.adminSettlements.credit);
  const open = settlements.filter((s) => s.status !== "cancelled");
  const pending = open.filter((s) => s.status === "pending");

  if (open.length) {
    return (
      <div className="space-y-3">
        {open.map((s) => (
          <SettlementLine key={s.id} s={s} symbol={symbol} network={network} />
        ))}
        {pending.length > 0 && (
          <FormDialog
            trigger={
              <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700">
                <CheckCircle2 className="size-4" /> Credit balances
              </Button>
            }
            title="Credit these amounts and settle the deal?"
            description="Each amount goes into that party's Es-crow balance at once and the deal closes. They can then request a withdrawal, which you approve separately."
            fields={[]}
            submitLabel="Credit balances"
            success="Credited. The deal is settled."
            onSubmit={() => credit({ txId })}
          />
        )}
        {canCancel && pending.length > 0 && (
          <FormDialog
            trigger={
              <Button variant="ghost" size="sm" className="text-muted-foreground">
                <XCircle className="size-4" /> Cancel this decision
              </Button>
            }
            title="Cancel the prepared settlement?"
            description="Nothing has been credited yet. The deal returns to the queue so you can decide again."
            tone="danger"
            fields={[{ name: "reason", label: "Reason", kind: "textarea" }]}
            submitLabel="Cancel decision"
            success="Decision cancelled"
            onSubmit={(v) => cancel({ txId, reason: v.reason! })}
          />
        )}
      </div>
    );
  }

  if (!kinds.length) return <p className="text-sm text-muted-foreground">No settlement is possible in this status.</p>;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {kinds.map((k) => {
          const p = preview[k];
          return (
            <div key={k} className="rounded-lg border bg-surface/60 p-3 text-sm">
              <p className="font-medium text-navy-900">{k === "split" ? "Split (50/50 shown)" : DECISION[k].label}</p>
              {p ? (
                <dl className="mt-2 space-y-1 text-xs">
                  {p.toSeller !== "0" && <Line k="Seller gets" v={<Amount value={p.toSeller} symbol={symbol} />} />}
                  {p.toBuyer !== "0" && <Line k="Buyer gets" v={<Amount value={p.toBuyer} symbol={symbol} />} />}
                  {p.overpayRefund !== "0" && <Line k="Overpay refund" v={<Amount value={p.overpayRefund} symbol={symbol} />} />}
                  {p.swap && p.swap.toBuyer !== "0" && <Line k="Buyer gets (swap)" v={<Amount value={p.swap.toBuyer} symbol={p.swap.symbol} />} />}
                  {p.swap && p.swap.toSeller !== "0" && <Line k="Seller gets back" v={<Amount value={p.swap.toSeller} symbol={p.swap.symbol} />} />}
                  <Line k="Platform keeps" v={<Amount value={p.platformFee} symbol={symbol} />} />
                </dl>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">Not available.</p>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        {kinds.map((k) => {
          const d = DECISION[k];
          if (!preview[k]) return null;
          return (
            <FormDialog
              key={k}
              trigger={
                <Button size="sm" className={d.cls}>
                  <d.icon className="size-4" /> {d.label}
                </Button>
              }
              title={d.label}
              description={
                k === "split"
                  ? "The platform fee is taken first; the rest is split by the seller's share. Each side's share goes to their Es-crow balance."
                  : "This prepares the amounts. You then credit them to the parties' Es-crow balances in a second step."
              }
              fields={[
                ...(k === "split"
                  ? [{ name: "pct", label: "Seller's share (%)", placeholder: "e.g. 60", inputMode: "decimal" as const, hint: "Between 0 and 100. The buyer gets the rest." }]
                  : []),
                { name: "reason", label: "Reason (shown in the audit log)", kind: "textarea" as const, placeholder: k === "release" ? "Buyer accepted the delivery." : "" },
              ]}
              submitLabel="Prepare settlement"
              success="Settlement prepared. Check it, then credit the balances."
              onSubmit={(v) => prepare({ txId, kind: k, reason: v.reason!, sellerPercent: k === "split" ? Number(v.pct) : undefined })}
            />
          );
        })}
      </div>
    </div>
  );
}

function Line({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function SettlementLine({ s, symbol, network }: { s: SettlementRow; symbol: string; network: string }) {
  const done = s.status === "paid";
  const onChain = !!s.txHash;
  return (
    <div className={cn("rounded-lg border p-3 text-sm", done ? "border-emerald-200 bg-emerald-50/50" : "bg-white")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-navy-900">{s.label ?? KIND_LABEL[s.kind] ?? s.kind}</span>
        <span className="flex items-center gap-2">
          <Amount value={s.amount} symbol={s.symbol ?? symbol} className="font-semibold" />
          <Tag tone={done ? "success" : "warning"}>{done ? (onChain ? "Sent" : "Credited") : "Prepared"}</Tag>
        </span>
      </div>
      {onChain && s.destination && (
        <div className="mt-2 space-y-1 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Sent on {network} to</span>
            <MonoValue value={s.destination} href={s.destinationUrl ?? undefined} />
          </div>
          {s.txHash && (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Hash</span>
              <MonoValue value={s.txHash} href={s.txUrl ?? undefined} />
              {s.txUrl && (
                <a href={s.txUrl} target="_blank" rel="noopener noreferrer" aria-label="Open in explorer" className="text-emerald-700">
                  <ExternalLink className="size-3.5" />
                </a>
              )}
            </div>
          )}
        </div>
      )}
      <p className="mt-1 text-xs text-muted-foreground">{s.reason}</p>
    </div>
  );
}
