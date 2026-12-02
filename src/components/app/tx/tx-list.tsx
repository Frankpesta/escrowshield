"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Download, Inbox, Plus, Search } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { CATEGORY_LABELS, STATUS_META } from "../../../../convex/lib/txRules";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatUsdCents } from "@/lib/format";
import { assetShort, fmtDate } from "@/lib/tx-format";
import { cn } from "@/lib/utils";
import { Countdown, StatusPill } from "./bits";

const TABS = [
  { value: "action", label: "Needs action" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "drafts", label: "Drafts" },
] as const;
type Tab = (typeof TABS)[number]["value"];

type Sort = "updated" | "amount" | "deadline";

function csvEscape(v: string) {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function TxList() {
  const router = useRouter();
  const params = useSearchParams();
  const tab = (TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "active") as Tab;
  const rows = useAuthedQuery(api.transactions.list, { tab: "all" });
  const [q, setQ] = useState(params.get("q") ?? "");
  const [role, setRole] = useState<"" | "buyer" | "seller">("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<Sort>("updated");

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { action: 0, active: 0, completed: 0, cancelled: 0, drafts: 0 };
    for (const r of rows ?? []) {
      if (r.needsAction) c.action++;
      c[bucket(r.status)]++;
    }
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (rows ?? []).filter(
      (r) =>
        (tab === "action" ? r.needsAction : bucket(r.status) === tab) &&
        (!role || r.role === role) &&
        (!category || r.category === category) &&
        (!needle || r.ref.toLowerCase().includes(needle) || r.title.toLowerCase().includes(needle) || (r.counterparty ?? "").toLowerCase().includes(needle)),
    );
    return list.sort((a, b) =>
      sort === "amount" ? b.priceUsdCents - a.priceUsdCents : sort === "deadline" ? (a.nextDeadline ?? Infinity) - (b.nextDeadline ?? Infinity) : b.updatedAt - a.updatedAt,
    );
  }, [rows, tab, role, category, q, sort]);

  function exportCsv() {
    const header = ["Reference", "Title", "Role", "Counterparty", "Status", "Price USD", "Asset", "Created"];
    const lines = (rows ?? []).map((r) =>
      [r.ref, r.title, r.role, r.counterparty ?? "", STATUS_META[r.status].label, (r.priceUsdCents / 100).toFixed(2), r.assetKey, new Date(r.createdAt).toISOString()].map(csvEscape).join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `escrowshield-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-900">Transactions</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={!rows?.length}>
            <Download className="size-4" /> Export CSV
          </Button>
          <Button asChild>
            <Link href="/app/transactions/new">
              <Plus className="size-4" /> New transaction
            </Link>
          </Button>
        </div>
      </div>

      <div role="tablist" aria-label="Transaction status" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => router.replace(`/app/transactions?tab=${t.value}`, { scroll: false })}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap",
              tab === t.value ? "border-emerald-600 text-navy-900" : "border-transparent text-muted-foreground hover:text-navy-900",
            )}
          >
            {t.label}
            {counts[t.value] > 0 && (
              <span className={cn("ml-2 rounded-full px-1.5 text-[11px]", t.value === "action" ? "bg-emerald-500 text-navy-950" : "bg-muted")}>{counts[t.value]}</span>
            )}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by reference, title or counterparty"
            aria-label="Search transactions"
            className="h-10 w-full rounded-lg border bg-white pr-3 pl-9 text-sm outline-none focus:border-emerald-500"
          />
        </div>
        <Select label="Role" value={role} onChange={(v) => setRole(v as typeof role)} options={[["", "Any role"], ["buyer", "Buying"], ["seller", "Selling"]]} />
        <Select label="Category" value={category} onChange={setCategory} options={[["", "Any category"], ...Object.entries(CATEGORY_LABELS)]} />
        <Select label="Sort" value={sort} onChange={(v) => setSort(v as Sort)} options={[["updated", "Recently updated"], ["amount", "Amount"], ["deadline", "Next deadline"]]} />
      </div>

      <div className="overflow-hidden rounded-xl border bg-white">
        {rows === undefined ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center text-muted-foreground">
            <Inbox className="size-8" />
            <p>{tab === "action" ? "Nothing needs you right now." : "No transactions here yet."}</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Transaction</TableHead>
                <TableHead className="hidden sm:table-cell">Role</TableHead>
                <TableHead className="hidden md:table-cell">Counterparty</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Next deadline</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={r.id} className="relative">
                  <TableCell className="max-w-64">
                    <Link
                      href={r.status === "draft" ? `/app/transactions/new?draft=${r.id}` : `/app/transactions/${r.id}`}
                      className="block truncate font-medium text-navy-900 after:absolute after:inset-0"
                    >
                      {r.title}
                    </Link>
                    <span className="font-mono text-xs text-muted-foreground">
                      {r.ref} · {fmtDate(r.createdAt)}
                    </span>
                  </TableCell>
                  <TableCell className="hidden capitalize sm:table-cell">{r.role}</TableCell>
                  <TableCell className="hidden max-w-48 truncate md:table-cell">{r.counterparty ?? "Link invite"}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <div className="font-medium">{r.priceUsdCents ? formatUsdCents(r.priceUsdCents) : "—"}</div>
                    {r.assetKey && <div className="text-xs text-muted-foreground">{assetShort(r.assetKey)}</div>}
                  </TableCell>
                  <TableCell>
                    <StatusPill status={r.status} />
                    {r.needsAction && <span className="ml-1 inline-block size-2 rounded-full bg-emerald-500" aria-label="Needs your action" />}
                  </TableCell>
                  <TableCell className="hidden text-sm lg:table-cell">{r.nextDeadline ? <Countdown to={r.nextDeadline} /> : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}

function bucket(status: keyof typeof STATUS_META): Exclude<Tab, "action"> {
  if (status === "draft") return "drafts";
  if (status === "completed" || status === "refunded") return "completed";
  if (status === "cancelled" || status === "expired") return "cancelled";
  return "active";
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 rounded-lg border bg-white px-3 text-sm">
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
