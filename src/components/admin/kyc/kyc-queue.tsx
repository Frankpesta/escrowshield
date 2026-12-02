"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Inbox } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { countryName } from "@/lib/countries";
import { cn } from "@/lib/utils";
import { fmtDateTime, ID_TYPE_LABELS, timeAgo } from "./kyc-shared";

type Status = "pending" | "approved" | "rejected";
const TABS: { value: Status; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

export function KycQueue() {
  const [status, setStatus] = useState<Status>("pending");
  const rows = useAuthedQuery(api.kyc.adminList, { status });
  const counts = useAuthedQuery(api.kyc.adminCounts);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">KYC reviews</h1>
        <p className="mt-1 text-muted-foreground">Pending submissions are listed oldest first.</p>
      </div>
      <div role="tablist" aria-label="Status" className="inline-flex rounded-lg border bg-white p-1">
        {TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={status === t.value}
            onClick={() => setStatus(t.value)}
            className={cn(
              "rounded-md px-4 py-1.5 text-sm font-medium",
              status === t.value ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900",
            )}
          >
            {t.label}
            {t.value === "pending" && !!counts?.pending && (
              <span className="ml-2 rounded-full bg-emerald-500 px-1.5 text-[11px] text-navy-950">{counts.pending}</span>
            )}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border bg-white">
        {rows === undefined ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center text-muted-foreground">
            <Inbox className="size-8" />
            <p>{status === "pending" ? "Nothing to review. The queue is clear." : `No ${status} submissions yet.`}</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Legal name</TableHead>
                <TableHead>Account</TableHead>
                <TableHead className="hidden md:table-cell">Country</TableHead>
                <TableHead className="hidden md:table-cell">ID</TableHead>
                <TableHead>{status === "pending" ? "Waiting" : "Reviewed"}</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className="relative">
                  <TableCell className="font-medium text-navy-900">
                    <Link href={`/admin/kyc/review?id=${r.id}`} className="after:absolute after:inset-0">
                      {r.legalName}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">@{r.user?.username}</div>
                    <div className="text-xs text-muted-foreground">{r.user?.email}</div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{countryName(r.country)}</TableCell>
                  <TableCell className="hidden md:table-cell">{ID_TYPE_LABELS[r.idType]}</TableCell>
                  <TableCell title={fmtDateTime(r.reviewedAt ?? r.submittedAt)}>
                    {timeAgo(status === "pending" ? r.submittedAt : (r.reviewedAt ?? r.submittedAt))}
                  </TableCell>
                  <TableCell>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
