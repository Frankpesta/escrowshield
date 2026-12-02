"use client";

import { useState } from "react";
import { useConvex } from "convex/react";
import { Download, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { fmtDateTime } from "@/components/admin/kyc/kyc-shared";
import { Card, Empty, Loading, PageHeader } from "./shared";

type Row = FunctionReturnType<typeof api.adminAudit.list>["rows"][number];
const PAGE = 100;

/** "YYYY-MM-DD" in the admin's own time zone → start / end of that local day (ms). */
const dayStart = (iso: string) => (iso ? new Date(`${iso}T00:00:00`).getTime() : undefined);
const dayEnd = (iso: string) => (iso ? new Date(`${iso}T23:59:59.999`).getTime() : undefined);
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function AuditLog() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [action, setAction] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [exporting, setExporting] = useState(false);
  const convex = useConvex();

  const filters = { from: dayStart(from), to: dayEnd(to), action: action || undefined };
  const data = useAuthedQuery(api.adminAudit.list, { ...filters, limit });
  const actions = useAuthedQuery(api.adminAudit.actions);

  async function exportCsv() {
    setExporting(true);
    try {
      const { rows, truncated } = await convex.query(api.adminAudit.list, { ...filters, limit: 5000 });
      download(`audit-log-${from || "start"}-to-${to || todayIso()}.csv`, toCsv(rows));
      if (truncated) toast.warning("Exported the newest 5,000 rows. Narrow the date range to export the rest.");
    } catch {
      toast.error("Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Every admin action, newest first. Entries can't be edited or deleted."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={exporting || !data?.rows.length}>
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Export CSV
          </Button>
        }
      />

      <div className="grid gap-4 rounded-xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="audit-from">From</Label>
          <DatePicker id="audit-from" value={from} onChange={(v) => { setFrom(v); setLimit(PAGE); }} max={to || todayIso()} min="2024-01-01" placeholder="Any date" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="audit-to">To</Label>
          <DatePicker id="audit-to" value={to} onChange={(v) => { setTo(v); setLimit(PAGE); }} min={from || "2024-01-01"} max={todayIso()} placeholder="Today" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="audit-action">Action</Label>
          <select
            id="audit-action"
            value={action}
            onChange={(e) => { setAction(e.target.value); setLimit(PAGE); }}
            className="h-11 w-full rounded-lg border bg-white px-3 text-sm"
          >
            <option value="">All actions</option>
            {[...new Set((actions ?? []).map((a) => a.split(".")[0] + "."))].map((p) => (
              <option key={p} value={p}>
                {p}*
              </option>
            ))}
            {(actions ?? []).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <Button
          variant="ghost"
          className="h-11"
          disabled={!from && !to && !action}
          onClick={() => {
            setFrom("");
            setTo("");
            setAction("");
            setLimit(PAGE);
          }}
        >
          <X className="size-4" /> Clear
        </Button>
      </div>

      <Card className="[&>div]:p-0">
        {data === undefined ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : data.rows.length === 0 ? (
          <Empty>No entries match these filters.</Empty>
        ) : (
          <ul className="divide-y">
            {data.rows.map((r) => (
              <AuditRow key={r.id} r={r} />
            ))}
          </ul>
        )}
      </Card>
      {data?.truncated && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}

function AuditRow({ r }: { r: Row }) {
  const [open, setOpen] = useState(false);
  const hasDiff = r.before !== null || r.after !== null;
  return (
    <li className="px-5 py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p>
          <span className="font-mono text-[13px] font-semibold text-navy-900">{r.action}</span>
          <span className="text-muted-foreground">
            {" "}
            on {r.entityType}
            {r.entityId && <span className="font-mono text-xs"> {r.entityId.slice(0, 12)}…</span>}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">
          {r.actorType === "system" ? "system" : `@${r.actor}`} · {fmtDateTime(r.at)}
          {r.ip && ` · ${r.ip}`}
        </p>
      </div>
      {r.reason && <p className="mt-1 text-slate-700">“{r.reason}”</p>}
      {hasDiff && (
        <button type="button" onClick={() => setOpen((o) => !o)} className="mt-1 text-xs font-medium text-emerald-700 hover:underline">
          {open ? "Hide details" : "Show details"}
        </button>
      )}
      {open && (
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <pre className="overflow-x-auto rounded bg-surface p-2 text-[11px]">before: {JSON.stringify(r.before, null, 1)}</pre>
          <pre className="overflow-x-auto rounded bg-surface p-2 text-[11px]">after: {JSON.stringify(r.after, null, 1)}</pre>
        </div>
      )}
    </li>
  );
}

function toCsv(rows: Row[]): string {
  const cells = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
    // Quote everything; neutralise spreadsheet formulas.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ["time_utc", "actor_type", "actor", "action", "entity_type", "entity_id", "reason", "ip", "before", "after"];
  const lines = rows.map((r) =>
    [new Date(r.at).toISOString(), r.actorType, r.actor, r.action, r.entityType, r.entityId, r.reason, r.ip, r.before, r.after].map(cells).join(","),
  );
  return [header.join(","), ...lines].join("\r\n");
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["﻿", text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
