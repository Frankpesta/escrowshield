"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { STATUS_META } from "../../../../convex/lib/txRules";
import type { TxStatus } from "../../../../convex/lib/transitions";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/app/tx/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { assetShort, fmtDate } from "@/lib/tx-format";
import { Card, Empty, Loading, PageHeader, Tag, usd } from "./shared";

const PAGE = 50;

export function TxAdminList() {
  const initial = useSearchParams().get("status");
  const [status, setStatus] = useState<TxStatus | "">(initial && initial in STATUS_META ? (initial as TxStatus) : "");
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  // Debounce typing so every keystroke isn't a new query.
  useEffect(() => {
    const id = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(id);
  }, [input]);

  const rows = useAuthedQuery(api.adminTransactions.list, { status: status || undefined, search: search || undefined, flagged: flagged || undefined, limit });

  return (
    <div className="space-y-6">
      <PageHeader title="Transactions" description="Every deal on the platform. Search by reference (ES-…) or title." />
      <div className="flex flex-col gap-3 rounded-xl border bg-white p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="ES-ABC123 or a title"
            aria-label="Search transactions"
            className="h-10 w-full rounded-lg border bg-surface pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as TxStatus | "");
            setLimit(PAGE);
          }}
          className="h-10 rounded-lg border bg-white px-3 text-sm"
        >
          <option value="">All statuses</option>
          {(Object.keys(STATUS_META) as TxStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_META[s].label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 px-1 text-sm">
          <input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} className="size-4 accent-emerald-600" />
          Flagged only
        </label>
      </div>

      <Card className="overflow-hidden [&>div]:p-0">
        {rows === undefined ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <Empty>No transactions match.</Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Deal</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Parties</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="hidden lg:table-cell">Updated</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className="relative">
                  <TableCell>
                    <Link href={`/admin/transactions/view?id=${r.id}`} className="font-medium text-navy-900 after:absolute after:inset-0">
                      {r.ref}
                    </Link>
                    <div className="max-w-[16rem] truncate text-xs text-muted-foreground">{r.title}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {r.refundDue && <Tag tone="danger">Refund due</Tag>}
                      {r.flags.map((f) => (
                        <Tag key={f} tone="warning">
                          {f.replace(/_/g, " ")}
                        </Tag>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusPill status={r.status} />
                  </TableCell>
                  <TableCell className="hidden text-sm md:table-cell">
                    <div>S: @{r.seller ?? "—"}</div>
                    <div>B: @{r.buyer ?? "—"}</div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="font-medium tabular-nums">{usd(r.priceUsdCents)}</div>
                    <div className="text-xs text-muted-foreground">{assetShort(r.assetKey)}</div>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{fmtDate(r.updatedAt)}</TableCell>
                  <TableCell>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {rows && rows.length >= limit && !search.startsWith("ES-") && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
