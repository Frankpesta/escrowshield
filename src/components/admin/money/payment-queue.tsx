"use client";

import Link from "next/link";
import { useMutation } from "convex/react";
import { AlertTriangle, CheckCircle2, ExternalLink, SearchX } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { MonoValue } from "@/components/app/tx/bits";
import { fmtDateTime, timeAgo } from "@/components/admin/kyc/kyc-shared";
import { Amount, Card, Empty, Facts, FormDialog, Loading, PageHeader, Tag, usd } from "./shared";

type Row = FunctionReturnType<typeof api.adminPayments.queue>["submitted"][number];

export function PaymentQueue() {
  const data = useAuthedQuery(api.adminPayments.queue);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment confirmations"
        description="Check each reported payment on the explorer, then record what actually arrived. Oldest first."
      />
      <Card title={`Waiting for verification${data ? ` (${data.submitted.length})` : ""}`}>
        {data === undefined ? <Loading /> : data.submitted.length === 0 ? <Empty>No payments waiting. The queue is clear.</Empty> : (
          <div className="space-y-4">
            {data.submitted.map((r) => (
              <PaymentCard key={r.id} r={r} />
            ))}
          </div>
        )}
      </Card>
      <Card
        title={`Underpaid, waiting for a top-up${data ? ` (${data.underpaid.length})` : ""}`}
        description="The buyer was asked to send the difference. Refund what was received from the Release & refunds queue if they don't."
      >
        {data === undefined ? <Loading rows={1} /> : data.underpaid.length === 0 ? <Empty>No underpaid deals.</Empty> : (
          <ul className="divide-y">
            {data.underpaid.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <Link href={`/admin/transactions/view?id=${r.id}`} className="font-medium text-navy-900 hover:underline">
                    {r.ref} · {r.title}
                  </Link>
                  <p className="text-muted-foreground">
                    Received <Amount value={r.receivedSoFar} symbol={r.asset.symbol} /> · short <Amount value={r.shortfall} symbol={r.asset.symbol} className="text-amber-700" />
                  </p>
                </div>
                <span className="text-muted-foreground">@{r.buyer?.username}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function PaymentCard({ r }: { r: Row }) {
  const confirm = useMutation(api.adminPayments.confirm);
  const notFound = useMutation(api.adminPayments.notFound);
  const sym = r.asset.symbol;
  const expected = r.isTopup ? r.shortfall : r.quote?.amountDue;

  return (
    <article className="rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/transactions/view?id=${r.id}`} className="font-semibold text-navy-900 hover:underline">
              {r.ref}
            </Link>
            {r.isTopup && <Tag tone="info">Top-up</Tag>}
            {r.quote?.expiredBeforeSubmit && (
              <Tag tone="warning">
                <AlertTriangle className="mr-1 size-3" /> Paid after quote expired
              </Tag>
            )}
          </div>
          <p className="truncate text-sm text-muted-foreground">{r.title}</p>
        </div>
        <p className="text-sm text-muted-foreground" title={r.submittedAt ? fmtDateTime(r.submittedAt) : undefined}>
          Reported {r.submittedAt ? timeAgo(r.submittedAt) : "—"}
        </p>
      </div>

      <Facts
        className="mt-4"
        items={[
          [r.isTopup ? "Top-up expected" : "Amount due", <Amount key="due" value={expected} symbol={sym} className="text-base font-semibold" />],
          ...(r.isTopup ? ([["Received before", <Amount key="b" value={r.receivedSoFar} symbol={sym} />]] as [string, React.ReactNode][]) : []),
          ["Deal value", `${usd(r.usdCents)} at ${r.quote ? `$${Number(r.quote.usdPerUnit).toLocaleString("en-US", { maximumFractionDigits: 6 })}` : "—"} / ${sym}`],
          ["Network", r.asset.network],
          ["Tx hash", r.paymentTxHash ? <MonoValue value={r.paymentTxHash} href={r.paymentTxUrl ?? undefined} /> : "—"],
          ["Should arrive at", r.receivingAddress ? <MonoValue value={r.receivingAddress} href={r.receivingAddressUrl ?? undefined} /> : "—"],
          ...(r.receivingMemo ? ([["Memo", r.receivingMemo]] as [string, React.ReactNode][]) : []),
          ["Buyer", `@${r.buyer?.username} · ${r.buyer?.email}`],
        ]}
      />

      <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
        {r.paymentTxUrl && (
          <Button asChild variant="outline" size="sm">
            <a href={r.paymentTxUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" /> Open on explorer
            </a>
          </Button>
        )}
        <FormDialog
          trigger={
            <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700">
              <CheckCircle2 className="size-4" /> Record amount received
            </Button>
          }
          title={`Record payment for ${r.ref}`}
          description={
            <>
              Enter exactly what the explorer shows arriving at the company address for this hash. Enough → funded. Less → underpaid, and the buyer is asked to top up.
            </>
          }
          fields={[
            {
              name: "amount",
              label: `Amount received (${sym})`,
              placeholder: "0.00",
              inputMode: "decimal",
              mono: true,
              fill: expected ? { label: `Use expected ${expected}`, value: expected } : undefined,
              hint: `Expected ${expected ?? "—"} ${sym} on ${r.asset.network}. Check the token and the network, not only the number.`,
            },
            { name: "note", label: "Note", kind: "textarea", optional: true, placeholder: "e.g. 19 confirmations on Tronscan" },
          ]}
          submitLabel="Record payment"
          success="Payment recorded"
          onSubmit={(v) => confirm({ txId: r.id, amount: v.amount!, note: v.note || undefined })}
        />
        <FormDialog
          trigger={
            <Button size="sm" variant="outline" className="text-red-700 hover:bg-red-50 hover:text-red-800">
              <SearchX className="size-4" /> Not found
            </Button>
          }
          title="Payment not found"
          description={
            r.isTopup
              ? "The deal goes back to underpaid and the buyer is asked to check the hash and resubmit."
              : "The deal goes back to awaiting payment with at least 24 hours to pay, and the buyer is asked to check the hash and network."
          }
          tone="danger"
          fields={[{ name: "reason", label: "Reason shown to the buyer", kind: "textarea", placeholder: "e.g. No transaction with this hash on Tron." }]}
          submitLabel="Mark not found"
          success="Buyer notified"
          onSubmit={(v) => notFound({ txId: r.id, reason: v.reason! })}
        />
      </div>
    </article>
  );
}
