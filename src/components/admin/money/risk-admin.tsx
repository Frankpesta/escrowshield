"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "convex/react";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, Plus, Trash2 } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { MonoValue } from "@/components/app/tx/bits";
import { fmtDateTime, timeAgo } from "@/components/admin/kyc/kyc-shared";
import { cn } from "@/lib/utils";
import { Card, Empty, FormDialog, Loading, PageHeader, Tag } from "./shared";

const SEV = {
  high: { icon: AlertOctagon, tone: "danger" as const, label: "High" },
  medium: { icon: AlertTriangle, tone: "warning" as const, label: "Medium" },
  low: { icon: Info, tone: "info" as const, label: "Low" },
};

export function RiskAdmin() {
  const [resolved, setResolved] = useState(false);
  const events = useAuthedQuery(api.adminRisk.events, { resolved });
  const resolve = useMutation(api.adminRisk.resolve);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk & watchlist"
        description="Automatic flags from the risk rules. High flags hold the deal once it holds money; clear the flag here, then release the hold on the deal."
      />
      <div role="tablist" className="inline-flex rounded-lg border bg-white p-1">
        {[false, true].map((r) => (
          <button
            key={String(r)}
            role="tab"
            aria-selected={resolved === r}
            onClick={() => setResolved(r)}
            className={cn("rounded-md px-4 py-1.5 text-sm font-medium", resolved === r ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900")}
          >
            {r ? "Resolved" : "Open flags"}
          </button>
        ))}
      </div>

      <Card className="[&>div]:p-0">
        {events === undefined ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : events.length === 0 ? (
          <Empty>{resolved ? "Nothing resolved yet." : "No open flags."}</Empty>
        ) : (
          <ul className="divide-y">
            {events.map((e) => {
              const s = SEV[e.severity];
              return (
                <li key={e.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                  <s.icon className={cn("mt-0.5 size-5 shrink-0", e.severity === "high" ? "text-red-600" : e.severity === "medium" ? "text-amber-600" : "text-sky-600")} aria-hidden />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium text-navy-900">
                      {e.label} <Tag tone={s.tone}>{s.label}</Tag>
                    </p>
                    <p className="text-muted-foreground">
                      {e.tx && (
                        <Link href={`/admin/transactions/view?id=${e.tx.id}`} className="font-medium text-emerald-700 hover:underline">
                          {e.tx.ref}
                        </Link>
                      )}
                      {e.tx && e.user && " · "}
                      {e.user && <span>@{e.user.username}</span>} · {timeAgo(e.at)}
                    </p>
                    {e.details && <pre className="mt-1 overflow-x-auto rounded bg-surface p-2 text-[11px] text-slate-600">{JSON.stringify(e.details)}</pre>}
                    {e.note && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        <CheckCircle2 className="mr-1 inline size-3.5 text-emerald-600" /> @{e.resolvedBy}: {e.note} {e.resolvedAt && `· ${fmtDateTime(e.resolvedAt)}`}
                      </p>
                    )}
                  </div>
                  {!resolved && (
                    <FormDialog
                      trigger={
                        <Button size="sm" variant="outline">
                          Resolve
                        </Button>
                      }
                      title="Resolve this flag"
                      description={e.severity === "high" && e.tx ? "If the deal is on hold, release the hold on the deal record afterwards." : undefined}
                      fields={[{ name: "note", label: "What did you check?", kind: "textarea" }]}
                      submitLabel="Resolve flag"
                      success="Flag resolved"
                      onSubmit={(v) => resolve({ id: e.id, note: v.note! })}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Watchlist />
    </div>
  );
}

function Watchlist() {
  const rows = useAuthedQuery(api.adminRisk.watchlist);
  const add = useMutation(api.adminRisk.addWatch);
  const remove = useMutation(api.adminRisk.removeWatch);
  return (
    <Card
      title="Address watchlist"
      description="Deals using a listed address get a high flag when terms lock; users saving one are flagged silently."
      actions={
        <FormDialog
          trigger={
            <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700">
              <Plus className="size-4" /> Add address
            </Button>
          }
          title="Add an address to the watchlist"
          fields={[
            { name: "address", label: "Wallet address", mono: true },
            { name: "note", label: "Why", kind: "textarea", placeholder: "e.g. Reported in a scam on 2 Dec" },
          ]}
          submitLabel="Add to watchlist"
          success="Address added"
          onSubmit={(v) => add({ address: v.address!, note: v.note! })}
        />
      }
    >
      {rows === undefined ? (
        <Loading rows={2} />
      ) : rows.length === 0 ? (
        <Empty>The watchlist is empty.</Empty>
      ) : (
        <ul className="divide-y">
          {rows.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <MonoValue value={w.address} />
                <p className="text-muted-foreground">
                  {w.note} · @{w.addedBy} · {timeAgo(w.at)}
                </p>
              </div>
              <FormDialog
                trigger={
                  <Button variant="ghost" size="icon" aria-label="Remove from watchlist" className="text-muted-foreground hover:text-red-700">
                    <Trash2 className="size-4" />
                  </Button>
                }
                title="Remove from the watchlist?"
                tone="danger"
                fields={[{ name: "reason", label: "Reason", kind: "textarea" }]}
                submitLabel="Remove"
                success="Removed"
                onSubmit={(v) => remove({ id: w.id, reason: v.reason! })}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
