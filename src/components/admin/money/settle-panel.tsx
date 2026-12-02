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
type Plan = { toSeller: string; toBuyer: string; overpayRefund: string; platformFee: string };

export type SettlementRow = {
  id: Id<"settlements">;
  kind: string;
  label?: string;
  status: "pending" | "paid" | "cancelled";
  amount: string;
  destination: string;
  destinationMemo: string | null;
  destinationUrl: string | null;
  txHash: string | null;
  txUrl: string | null;
  networkFee: string | null;
  reason: string;
};

const KIND_LABEL: Record<string, string> = {
  release: "Payout to seller",
  refund: "Refund to buyer",
  split_release: "Split: seller share",
  split_refund: "Split: buyer share",
  overpay_refund: "Overpayment refund to buyer",
};

const DECISION = {
  release: { label: "Release to seller", icon: Banknote, cls: "bg-emerald-600 text-white hover:bg-emerald-700" },
  refund: { label: "Refund buyer", icon: Undo2, cls: "bg-navy-900 text-white hover:bg-navy-800" },
  split: { label: "Split", icon: Scale, cls: "border border-input bg-white text-navy-900 hover:bg-muted" },
} as const;

/**
 * Decide (prepare) and pay (mark paid) a deal's settlement. Amounts and destinations come
 * from the server: the admin never types an address.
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
  const open = settlements.filter((s) => s.status !== "cancelled");

  if (open.length) {
    return (
      <div className="space-y-3">
        {open.map((s) => (
          <SettlementLine key={s.id} s={s} symbol={symbol} network={network} />
        ))}
        {canCancel && (
          <FormDialog
            trigger={
              <Button variant="ghost" size="sm" className="text-muted-foreground">
                <XCircle className="size-4" /> Cancel this decision
              </Button>
            }
            title="Cancel the prepared settlement?"
            description="Nothing has been paid yet. The deal returns to the queue so you can decide again."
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
                  ? "The platform fee is taken first; the rest is split by the seller's share. Each side is paid to their locked wallet."
                  : "This prepares the transfer with the amount and locked destination. You then send it from the company wallet and record the hash."
              }
              fields={[
                ...(k === "split"
                  ? [{ name: "pct", label: "Seller's share (%)", placeholder: "e.g. 60", inputMode: "decimal" as const, hint: "Between 0 and 100. The buyer gets the rest." }]
                  : []),
                { name: "reason", label: "Reason (shown in the audit log)", kind: "textarea" as const, placeholder: k === "release" ? "Buyer accepted the delivery." : "" },
              ]}
              submitLabel="Prepare settlement"
              success="Settlement prepared. Send it, then mark it paid."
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
  const markPaid = useMutation(api.adminSettlements.markPaid);
  const paid = s.status === "paid";
  return (
    <div className={cn("rounded-lg border p-3", paid ? "border-emerald-200 bg-emerald-50/50" : "border-amber-200 bg-amber-50/40")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-navy-900">{s.label ?? KIND_LABEL[s.kind] ?? s.kind}</span>
          {paid ? <Tag tone="success">Paid</Tag> : <Tag tone="warning">To send</Tag>}
        </div>
        <Amount value={s.amount} symbol={symbol} className="text-base font-semibold" />
      </div>
      <div className="mt-2 space-y-1 text-sm">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="text-muted-foreground">To</span>
          <MonoValue value={s.destination} full href={s.destinationUrl ?? undefined} />
        </div>
        {s.destinationMemo && (
          <p>
            <span className="text-muted-foreground">Memo</span> <span className="font-mono">{s.destinationMemo}</span>
          </p>
        )}
        {paid && s.txHash && (
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="text-muted-foreground">Hash</span>
            <MonoValue value={s.txHash} href={s.txUrl ?? undefined} />
            {s.txUrl && <ExternalLink className="size-3 text-muted-foreground" />}
            {s.networkFee && <span className="text-xs text-muted-foreground">network fee {s.networkFee} {symbol}</span>}
          </div>
        )}
      </div>
      {!paid && (
        <div className="mt-3">
          <FormDialog
            trigger={
              <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700">
                <CheckCircle2 className="size-4" /> Mark paid
              </Button>
            }
            title="Mark this transfer as sent"
            description={
              <>
                Only after you&apos;ve sent <strong>{s.amount} {symbol}</strong> on {network} to the address above. Each settlement can be marked paid once.
              </>
            }
            fields={[
              { name: "hash", label: "Transaction hash", mono: true, placeholder: "The hash of your transfer" },
              { name: "fee", label: `Network fee (${symbol})`, optional: true, inputMode: "decimal", mono: true, hint: "For the records only. It isn't deducted from the amount." },
            ]}
            submitLabel="Mark paid"
            success="Marked paid"
            onSubmit={(v) => markPaid({ settlementId: s.id, txHash: v.hash!, networkFee: v.fee || undefined })}
          />
        </div>
      )}
    </div>
  );
}
