"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { MonoValue } from "@/components/app/tx/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDateTime } from "@/components/admin/kyc/kyc-shared";
import { cn } from "@/lib/utils";
import { Amount, Card, Empty, Loading, PageHeader, Tag } from "./shared";

type Status = "pending" | "paid" | "cancelled" | "";
const PAGE = 100;

export function SettlementsList() {
  const [status, setStatus] = useState<Status>("");
  const [limit, setLimit] = useState(PAGE);
  const rows = useAuthedQuery(api.adminSettlements.list, { status: status || undefined, limit });

  return (
    <div className="space-y-6">
      <PageHeader title="Settlements" description="Every payout and refund the team has prepared, credited to a balance, or (before balances) sent on-chain." />
      <div role="tablist" className="inline-flex rounded-lg border bg-white p-1">
        {(["", "pending", "paid", "cancelled"] as Status[]).map((s) => (
          <button
            key={s || "all"}
            role="tab"
            aria-selected={status === s}
            onClick={() => {
              setStatus(s);
              setLimit(PAGE);
            }}
            className={cn("rounded-md px-4 py-1.5 text-sm font-medium capitalize", status === s ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900")}
          >
            {s || "All"}
          </button>
        ))}
      </div>
      <Card className="overflow-hidden [&>div]:p-0">
        {rows === undefined ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <Empty>No settlements yet.</Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Deal</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="hidden lg:table-cell">To</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    {s.tx ? (
                      <Link href={`/admin/transactions/view?id=${s.tx.id}`} className="font-medium text-navy-900 hover:underline">
                        {s.tx.ref}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{s.label}</TableCell>
                  <TableCell className="text-right">
                    <Amount value={s.amount} symbol={s.symbol} />
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {s.destination ? (
                      <MonoValue value={s.destination} href={s.destinationUrl ?? undefined} />
                    ) : (
                      <span className="text-sm">{s.recipient ? `@${s.recipient}'s balance` : "Balance"}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Tag tone={s.status === "paid" ? "success" : s.status === "pending" ? "warning" : "neutral"}>
                      {s.status === "paid" ? (s.txHash ? "sent" : "credited") : s.status === "pending" ? "prepared" : s.status}
                    </Tag>
                    {s.txHash && (
                      <div className="mt-1">
                        <MonoValue value={s.txHash} href={s.txUrl ?? undefined} />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {fmtDateTime(s.paidAt ?? s.createdAt)}
                    {s.paidBy && <div className="text-xs">by @{s.paidBy}</div>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {rows && rows.length >= limit && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
