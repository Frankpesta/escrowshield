"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "convex/react";
import { ShieldAlert } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { MonoValue } from "@/components/app/tx/bits";
import { Amount, Card, Empty, Facts, FormDialog, Loading, PageHeader, Tag, usd } from "@/components/admin/money/shared";
import { fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";

type Status = "requested" | "paid" | "rejected" | "cancelled";
const TABS: { v: Status; label: string }[] = [
  { v: "requested", label: "To approve" },
  { v: "paid", label: "Sent" },
  { v: "rejected", label: "Rejected" },
  { v: "cancelled", label: "Cancelled by user" },
];

/** /admin/withdrawals (money model v3): approve = you sent it and record the hash; reject = funds return. */
export function WithdrawalsAdmin() {
  const [status, setStatus] = useState<Status>("requested");
  const rows = useAuthedQuery(api.adminWithdrawals.list, { status });
  const counts = useAuthedQuery(api.adminWithdrawals.counts);
  const approve = useMutation(api.adminWithdrawals.approve);
  const reject = useMutation(api.adminWithdrawals.reject);
  const adjustAmount = useMutation(api.adminWithdrawals.adjustAmount);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Withdrawals"
        description="Users withdraw their EscrowShield balance to a saved wallet. Send the crypto from the company wallet, then record the transaction hash. Oldest first."
      />
      <div role="tablist" className="inline-flex flex-wrap rounded-lg border bg-white p-1 text-sm">
        {TABS.map((t) => (
          <button
            key={t.v}
            role="tab"
            aria-selected={status === t.v}
            onClick={() => setStatus(t.v)}
            className={cn("rounded-md px-3 py-1.5 font-medium", status === t.v ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900")}
          >
            {t.label}
            {t.v === "requested" && counts?.requested ? <span className="ml-1.5 tabular-nums opacity-80">{counts.requested}</span> : null}
          </button>
        ))}
      </div>

      {rows === undefined ? (
        <Loading rows={3} />
      ) : rows.length === 0 ? (
        <Card>
          <Empty>{status === "requested" ? "No withdrawals waiting." : "Nothing here yet."}</Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {rows.map((w) => (
            <Card
              key={w.id}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <Amount value={w.amount} symbol={w.asset.symbol} className="font-semibold" />
                  <span className="font-normal text-muted-foreground">· {w.asset.network}</span>
                  {w.flags.includes("watchlist_address") && (
                    <Tag tone="danger">
                      <ShieldAlert className="mr-1 size-3" /> Watchlisted address
                    </Tag>
                  )}
                  {w.userStatus && w.userStatus !== "active" && <Tag tone="danger">User {w.userStatus}</Tag>}
                </span>
              }
              description={w.usdCents !== null ? `≈ ${usd(w.usdCents)} at today's price` : undefined}
              actions={
                w.status === "requested" && (
                  <>
                    <FormDialog
                      trigger={
                        <Button size="sm" variant="outline">
                          Change amount
                        </Button>
                      }
                      title={`Change the amount: @${w.user?.username ?? "user"}`}
                      description={
                        <>
                          Now {w.amount} {w.asset.symbol}. The user has {w.userAvailable} {w.asset.symbol} more available. Lowering it returns the difference to their balance; raising
                          it takes the extra from their balance.
                          {(w.limits.min || w.limits.max) && (
                            <span className="mt-1 block">
                              Asset limits: {w.limits.min ? `min ${w.limits.min}` : "no min"} · {w.limits.max ? `max ${w.limits.max}` : "no max"} {w.asset.symbol}. As an admin you can go outside them.
                            </span>
                          )}
                        </>
                      }
                      fields={[
                        { name: "amount", label: `New amount (${w.asset.symbol})`, inputMode: "decimal", mono: true, defaultValue: w.amount },
                        { name: "reason", label: "Note to the user", kind: "textarea", optional: true },
                      ]}
                      submitLabel="Save amount"
                      success="Withdrawal amount changed"
                      onSubmit={(v) => adjustAmount({ id: w.id as Id<"withdrawals">, amount: v.amount!, reason: v.reason || undefined })}
                    />
                    <FormDialog
                      trigger={
                        <Button size="sm" variant="outline" className="border-red-300 text-red-700 hover:bg-red-50">
                          Reject
                        </Button>
                      }
                      title="Reject this withdrawal?"
                      description="The amount goes back to the user's balance and they're told your reason."
                      tone="danger"
                      fields={[{ name: "reason", label: "Reason (shown to the user)", kind: "textarea" }]}
                      submitLabel="Reject"
                      success="Withdrawal rejected"
                      onSubmit={(v) => reject({ id: w.id as Id<"withdrawals">, reason: v.reason! })}
                    />
                    <FormDialog
                      trigger={
                        <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700">
                          Approve
                        </Button>
                      }
                      title={`Approve: ${w.amount} ${w.asset.symbol}`}
                      description={
                        <>
                          Send exactly <strong>{w.amount} {w.asset.symbol}</strong> on <strong>{w.asset.network}</strong> from the company wallet to{" "}
                          <span className="font-mono break-all">{w.destination}</span>
                          {w.destinationMemo ? <> with memo <span className="font-mono">{w.destinationMemo}</span></> : null}, then record the hash. The network fee you pay is
                          deducted from what the user receives.
                        </>
                      }
                      fields={[
                        { name: "hash", label: "Transaction hash", mono: true },
                        { name: "fee", label: `Network fee (${w.asset.symbol})`, optional: true, inputMode: "decimal", hint: "As shown on the explorer." },
                      ]}
                      submitLabel="Mark as sent"
                      success="Withdrawal recorded as sent"
                      onSubmit={(v) => approve({ id: w.id as Id<"withdrawals">, txHash: v.hash!, networkFee: v.fee || undefined })}
                    />
                  </>
                )
              }
            >
              <Facts
                items={[
                  [
                    "User",
                    w.user ? (
                      <Link key="u" href={`/admin/users/view?id=${w.user.id}`} className="text-emerald-700 hover:underline">
                        @{w.user.username}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  ["To", <MonoValue key="d" value={w.destination} href={w.destinationUrl ?? undefined} />],
                  ...(w.destinationMemo ? ([["Memo", <span key="m" className="font-mono">{w.destinationMemo}</span>]] as [string, React.ReactNode][]) : []),
                  ["Requested", fmtDateTime(w.requestedAt)],
                  ...(w.requestedAmount ? ([["User asked for", `${w.requestedAmount} ${w.asset.symbol} (changed by an admin)`]] as [string, React.ReactNode][]) : []),
                  ...(w.status === "paid"
                    ? ([
                        ["Hash", <MonoValue key="h" value={w.txHash!} href={w.txUrl ?? undefined} />],
                        ["Network fee", w.networkFee ? `${w.networkFee} ${w.asset.symbol}` : "—"],
                        ["Sent by", `@${w.reviewer ?? "?"} · ${w.reviewedAt ? fmtDateTime(w.reviewedAt) : ""}`],
                      ] as [string, React.ReactNode][])
                    : []),
                  ...(w.status === "rejected"
                    ? ([
                        ["Reason", w.rejectReason],
                        ["Rejected by", `@${w.reviewer ?? "?"} · ${w.reviewedAt ? fmtDateTime(w.reviewedAt) : ""}`],
                      ] as [string, React.ReactNode][])
                    : []),
                ]}
              />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
