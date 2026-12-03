"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { CATEGORY_LABELS } from "../../../../convex/lib/txRules";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarList, fmtUsdFull, StatTile } from "@/components/admin/charts";
import { Card, Loading, PageHeader } from "@/components/admin/money/shared";
import { assetShort } from "@/lib/tx-format";
import { cn } from "@/lib/utils";

const RANGES = [3, 6, 12, 24] as const;
const monthName = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

function csvDownload(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** /admin/reports: monthly figures and breakdowns (plan M7). */
export function ReportsAdmin() {
  const [months, setMonths] = useState<(typeof RANGES)[number]>(12);
  // The browser's offset, so months start at local midnight.
  const [tz] = useState(() => -new Date().getTimezoneOffset());
  const r = useAuthedQuery(api.adminReports.monthly, { months, tzOffsetMinutes: tz });

  const total = r?.months.reduce(
    (s, m) => ({
      funded: s.funded + m.fundedUsdCents,
      fees: s.fees + m.feesUsdCents,
      deals: s.deals + m.dealsFunded,
      users: s.users + m.newUsers,
    }),
    { funded: 0, fees: 0, deals: 0, users: 0 },
  );

  const exportCsv = () => {
    if (!r) return;
    csvDownload(`escrowshield-monthly-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Month", "Deals started", "Deals funded", "Funded volume (USD)", "Released", "Refunded", "Fees earned (USD)", "Disputes", "New users", "KYC approved"],
      ...r.months.map((m) => [
        new Date(m.start).toISOString().slice(0, 7),
        m.dealsStarted,
        m.dealsFunded,
        (m.fundedUsdCents / 100).toFixed(2),
        m.released,
        m.refunded,
        (m.feesUsdCents / 100).toFixed(2),
        m.disputes,
        m.newUsers,
        m.kycApproved,
      ]),
    ]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Funded volume counts the deal price when the payment is confirmed. Fees count when a release is marked paid."
        actions={
          <>
            <div role="tablist" aria-label="Period" className="inline-flex rounded-lg border bg-white p-1 text-sm">
              {RANGES.map((n) => (
                <button
                  key={n}
                  role="tab"
                  aria-selected={months === n}
                  onClick={() => setMonths(n)}
                  className={cn("rounded-md px-3 py-1 font-medium", months === n ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900")}
                >
                  {n}m
                </button>
              ))}
            </div>
            <Button variant="outline" disabled={!r} onClick={exportCsv}>
              <Download className="size-4" /> CSV
            </Button>
          </>
        }
      />
      {!r || !total ? (
        <Loading rows={5} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label="Funded volume" value={fmtUsdFull(total.funded)} footer={<span className="text-xs text-muted-foreground">Last {months} months</span>} />
            <StatTile label="Fees earned" value={fmtUsdFull(total.fees)} />
            <StatTile label="Deals funded" value={total.deals.toLocaleString()} />
            <StatTile label="New users" value={total.users.toLocaleString()} />
          </div>
          <Card title="By month" className="overflow-hidden [&>div]:p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-right">Started</TableHead>
                    <TableHead className="text-right">Funded</TableHead>
                    <TableHead className="text-right">Volume</TableHead>
                    <TableHead className="text-right">Released</TableHead>
                    <TableHead className="text-right">Refunded</TableHead>
                    <TableHead className="text-right">Fees</TableHead>
                    <TableHead className="text-right">Disputes</TableHead>
                    <TableHead className="text-right">New users</TableHead>
                    <TableHead className="text-right">Verified</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...r.months].reverse().map((m) => (
                    <TableRow key={m.start} className="tabular-nums">
                      <TableCell className="font-medium text-navy-900">{monthName(m.start)}</TableCell>
                      <TableCell className="text-right">{m.dealsStarted}</TableCell>
                      <TableCell className="text-right">{m.dealsFunded}</TableCell>
                      <TableCell className="text-right font-medium">{fmtUsdFull(m.fundedUsdCents)}</TableCell>
                      <TableCell className="text-right">{m.released}</TableCell>
                      <TableCell className="text-right">{m.refunded}</TableCell>
                      <TableCell className="text-right">{fmtUsdFull(m.feesUsdCents)}</TableCell>
                      <TableCell className="text-right">{m.disputes}</TableCell>
                      <TableCell className="text-right">{m.newUsers}</TableCell>
                      <TableCell className="text-right">{m.kycApproved}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Funded deals by asset" description="Hover a row for the volume.">
              <BarList
                items={r.byAsset.map((a) => ({ key: a.key, label: assetShort(a.key), value: a.deals, hint: fmtUsdFull(a.fundedUsdCents) }))}
                emptyText="No funded deals in this period."
              />
            </Card>
            <Card title="Funded deals by category" description="Hover a row for the volume.">
              <BarList
                items={r.byCategory.map((c) => ({
                  key: c.key,
                  label: CATEGORY_LABELS[c.key as keyof typeof CATEGORY_LABELS] ?? c.key,
                  value: c.deals,
                  hint: fmtUsdFull(c.fundedUsdCents),
                }))}
                emptyText="No funded deals in this period."
              />
            </Card>
          </div>
          {r.truncated && <p className="text-sm text-amber-800">This period has more events than one report can scan, so the oldest months may be incomplete.</p>}
        </>
      )}
    </div>
  );
}
