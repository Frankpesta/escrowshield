"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { MonoValue } from "@/components/app/tx/bits";
import { Amount, Card, Empty, Facts, Loading, PageHeader } from "./shared";

export function Holdings() {
  const rows = useAuthedQuery(api.adminReports.holdings);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Holdings"
        description="What each company wallet should hold, from the records. Compare the ledger balance with the real balance on the explorer."
      />
      {rows === undefined ? (
        <Loading rows={2} />
      ) : rows.length === 0 ? (
        <Card>
          <Empty>No payments have been recorded yet.</Empty>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((r) => (
            <Card
              key={r.assetKey}
              title={`${r.symbol} · ${r.network}`}
              actions={
                r.mismatch ? (
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-red-700">
                    <AlertTriangle className="size-4" /> Mismatch
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700">
                    <CheckCircle2 className="size-4" /> Consistent
                  </span>
                )
              }
            >
              <div className="mb-4 rounded-lg bg-surface p-4">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Ledger balance (should be in the wallet)</p>
                <p className="mt-1 text-2xl font-semibold text-navy-900">
                  <Amount value={r.ledgerBalance} symbol={r.symbol} />
                </p>
              </div>
              <Facts
                items={[
                  ["Total received", <Amount key="i" value={r.totalIn} symbol={r.symbol} />],
                  ["Total sent out", <Amount key="o" value={r.totalOut} symbol={r.symbol} />],
                  ["Held for open deals", <Amount key="h" value={r.heldForDeals} symbol={r.symbol} />],
                  ["Owed in user balances", <Amount key="ub" value={r.heldInBalances} symbol={r.symbol} />],
                  ["Fees and dust retained", <Amount key="k" value={r.retained} symbol={r.symbol} className={r.mismatch ? "text-red-700" : undefined} />],
                  ["Open deals with money", r.openDeals],
                  ["Prepared, not yet sent", r.pendingPayouts.count ? <Amount key="p" value={`${r.pendingPayouts.amount} (${r.pendingPayouts.count})`} symbol={r.symbol} /> : "None"],
                  ["Wallet", <MonoValue key="w" value={r.receivingAddress} href={r.receivingAddressUrl} />],
                ]}
              />
              {r.mismatch && (
                <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                  The ledger shows less than open deals need. Check recent settlements and the explorer before paying anything else out.
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
