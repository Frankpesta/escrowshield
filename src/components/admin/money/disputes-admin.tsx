"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useMutation } from "convex/react";
import { AlertTriangle, ArrowLeft, Clock, FileText, Gavel, MessageSquare, Send } from "lucide-react";
import { toast } from "sonner";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Countdown, StatusPill } from "@/components/app/tx/bits";
import { fmtDateTime, timeAgo } from "@/components/admin/kyc/kyc-shared";
import { errorMessage } from "@/lib/convex-error";
import { cn } from "@/lib/utils";
import { Amount, Card, Empty, Facts, FormDialog, Loading, PageHeader, Tag, usd } from "./shared";
import { SettlePanel } from "./settle-panel";

const REASONS: Record<string, string> = { not_received: "Not received", not_as_described: "Not as described", access_revoked: "Access taken back", other: "Other" };
const STATUS: Record<string, { label: string; tone: "danger" | "warning" | "info" | "success" | "neutral" }> = {
  open: { label: "Needs review", tone: "danger" },
  awaiting_buyer: { label: "Waiting for buyer", tone: "info" },
  awaiting_seller: { label: "Waiting for seller", tone: "info" },
  deciding: { label: "Decided, paying out", tone: "success" },
  resolved: { label: "Resolved", tone: "neutral" },
};

export function DisputeQueue() {
  const rows = useAuthedQuery(api.adminDisputes.queue);
  return (
    <div className="space-y-6">
      <PageHeader title="Disputes" description="Overdue responses first, then disputes waiting on the team, then by deadline." />
      <Card className="[&>div]:p-0">
        {rows === undefined ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <Empty>No open disputes.</Empty>
        ) : (
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.id} className="relative flex flex-wrap items-center gap-4 px-5 py-4 hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <Link href={`/admin/disputes/view?id=${r.id}`} className="font-medium text-navy-900 after:absolute after:inset-0">
                    {r.tx?.ref} · {r.tx?.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {REASONS[r.reason]} · opened by @{r.openedBy} {timeAgo(r.openedAt)} · S @{r.tx?.seller} / B @{r.tx?.buyer}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 text-sm">
                  <Tag tone={r.overdue ? "danger" : STATUS[r.status]!.tone}>{r.overdue ? "Response overdue" : STATUS[r.status]!.label}</Tag>
                  {r.responseDeadline && !r.overdue && (
                    <span className="text-xs text-muted-foreground">
                      due in <Countdown to={r.responseDeadline} />
                    </span>
                  )}
                  {r.tx && <span className="text-xs tabular-nums text-muted-foreground">{usd(r.tx.priceUsdCents)}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

type D = NonNullable<FunctionReturnType<typeof api.adminDisputes.get>>;

export function DisputeWorkspace() {
  const id = useSearchParams().get("id") as Id<"disputes"> | null;
  const d = useAuthedQuery(api.adminDisputes.get, id ? { id } : "skip");
  if (!id) return <Empty>No dispute selected.</Empty>;
  if (d === undefined) return <Loading rows={4} />;
  if (d === null) return <Empty>Dispute not found.</Empty>;
  return <Workspace d={d} />;
}

function Workspace({ d }: { d: D }) {
  const requestInfo = useMutation(api.adminDisputes.requestInfo);
  const decide = useMutation(api.adminDisputes.decide);
  const sym = d.tx.symbol;
  const closed = d.status === "deciding" || d.status === "resolved";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/disputes" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-navy-900">
          <ArrowLeft className="size-4" /> Disputes
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-navy-900">Dispute · {d.tx.ref}</h1>
          <Tag tone={STATUS[d.status]!.tone}>{STATUS[d.status]!.label}</Tag>
          <StatusPill status={d.tx.status} />
          <Link href={`/admin/transactions/view?id=${d.tx.id}`} className="text-sm font-medium text-emerald-700 hover:underline">
            Full deal record
          </Link>
        </div>
        <p className="mt-1 text-muted-foreground">
          {d.tx.title} · {usd(d.tx.priceUsdCents)} · opened by the {d.openedBy} (@{d.openedByName}) {timeAgo(d.openedAt)}
        </p>
        {d.responseDeadline && (
          <p className="mt-2 inline-flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-1.5 text-sm text-sky-900">
            <Clock className="size-4" /> Waiting for the {d.status.replace("awaiting_", "")}: <Countdown to={d.responseDeadline} expiredText="overdue" />
          </p>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title="Claims and evidence">
            <ol className="space-y-3">
              <Entry side={d.openedBy} by={d.openedByName} at={d.openedAt} title={`Opened · ${REASONS[d.reason]}`} text={d.description} />
              {d.delivery && (
                <Entry side="seller" by={d.seller?.username ?? null} at={d.delivery.at} title={`Delivery · ${d.delivery.method.replace(/_/g, " ")}`} text={d.delivery.notes + (d.delivery.txHash ? `\nTx hash: ${d.delivery.txHash}` : "")} files={d.delivery.files} />
              )}
              {d.evidence.map((e) => (
                <Entry key={e.id} side={e.side} by={e.by} at={e.at} text={e.text} files={e.files} />
              ))}
            </ol>
          </Card>
          <Chat txId={d.tx.id} messages={d.messages} />
        </div>

        <div className="space-y-6">
          <Card title="Parties">
            <Facts
              items={[
                ["Seller", d.seller ? `@${d.seller.username} · tier ${d.seller.tier} · ${d.seller.completedCount} completed` : "—"],
                ["Buyer", d.buyer ? `@${d.buyer.username} · tier ${d.buyer.tier} · ${d.buyer.completedCount} completed` : "—"],
                ["In escrow", <Amount key="r" value={d.tx.received} symbol={sym} />],
              ]}
            />
          </Card>

          {!closed && (
            <Card title="Ask for information" description="The side gets an email and a deadline. When it passes, the dispute comes back here.">
              <div className="flex flex-wrap gap-2">
                {(["seller", "buyer"] as const).map((side) => (
                  <FormDialog
                    key={side}
                    trigger={
                      <Button variant="outline" size="sm">
                        <MessageSquare className="size-4" /> Ask the {side}
                      </Button>
                    }
                    title={`Request information from the ${side}`}
                    fields={[
                      { name: "message", label: "What do you need?", kind: "textarea", placeholder: "e.g. A screenshot of the registrar's transfer confirmation." },
                      { name: "hours", label: "Deadline (hours)", defaultValue: "72", inputMode: "decimal", hint: "12 hours to 7 days. 72 hours is the standard." },
                    ]}
                    submitLabel="Send request"
                    success={`Request sent to the ${side}`}
                    onSubmit={(v) => requestInfo({ id: d.id, from: side, message: v.message!, hours: Number(v.hours) })}
                  />
                ))}
              </div>
            </Card>
          )}

          <Card title="Decision" description={closed ? undefined : "Prepares the transfers from the locked wallets. You then send them and mark them paid."}>
            {closed ? (
              <div className="space-y-3 text-sm">
                <p className="font-semibold text-navy-900">
                  <Gavel className="mr-1 inline size-4" /> {d.outcome} {d.decidedBy && <span className="font-normal text-muted-foreground">by @{d.decidedBy}</span>}
                </p>
                {d.publicReason && <p className="text-slate-700">{d.publicReason}</p>}
                {d.internalReason && <p className="rounded bg-surface p-2 text-xs text-muted-foreground">Internal: {d.internalReason}</p>}
                <SettlePanel txId={d.tx.id} symbol={sym} network={d.tx.network} kinds={[]} preview={{}} settlements={d.settlements} canCancel={d.settlements.length > 0 && d.settlements.every((s) => s.status === "pending")} />
              </div>
            ) : !d.canDecide ? (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                {d.tx.status === "on_hold" ? "The deal is on hold. Release the hold on the deal record before deciding." : "A decision isn't possible in the deal's current status."}
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-3">
                  {(["release", "refund", "split"] as const).map((k) => {
                    const p = d.preview[k];
                    return (
                      <div key={k} className="rounded-lg border bg-surface/60 p-3 text-xs">
                        <p className="font-medium text-navy-900">{k === "split" ? "Split (50/50 shown)" : k === "release" ? "Release" : "Refund"}</p>
                        {p && (
                          <div className="mt-1 space-y-0.5 text-muted-foreground">
                            {p.toSeller !== "0" && <p>Seller {p.toSeller} {sym}</p>}
                            {p.toBuyer !== "0" && <p>Buyer {p.toBuyer} {sym}</p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["release", "refund", "split"] as const).map((k) => (
                    <FormDialog
                      key={k}
                      trigger={
                        <Button size="sm" className={cn(k === "release" ? "bg-emerald-600 text-white hover:bg-emerald-700" : k === "refund" ? "bg-navy-900 text-white hover:bg-navy-800" : "border border-input bg-white text-navy-900 hover:bg-muted")}>
                          {k === "release" ? "Release to seller" : k === "refund" ? "Refund buyer" : "Split"}
                        </Button>
                      }
                      title={k === "release" ? "Decide: release to the seller" : k === "refund" ? "Decide: refund the buyer" : "Decide: split the funds"}
                      description="Both parties see the public reason. The internal reason goes to the audit log only."
                      fields={[
                        ...(k === "split" ? [{ name: "pct", label: "Seller's share (%)", inputMode: "decimal" as const, placeholder: "e.g. 60" }] : []),
                        { name: "public", label: "Reason shown to both parties", kind: "textarea" as const, placeholder: "Explain the decision in plain words." },
                        { name: "internal", label: "Internal reason", kind: "textarea" as const },
                      ]}
                      submitLabel="Decide and prepare transfers"
                      success="Decision recorded. Send the transfers, then mark them paid."
                      onSubmit={(v) => decide({ id: d.id, outcome: k, sellerPercent: k === "split" ? Number(v.pct) : undefined, publicReason: v.public!, internalReason: v.internal! })}
                    />
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Entry({ side, by, at, title, text, files = [] }: { side: string; by: string | null; at: number; title?: string; text: string; files?: { id: string; fileName: string; url: string | null }[] }) {
  return (
    <li className={cn("rounded-lg border p-3 text-sm", side === "admin" ? "border-emerald-200 bg-emerald-50/60" : side === "buyer" ? "bg-sky-50/40" : "bg-white")}>
      <p className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span>
          <span className="font-semibold text-navy-900 capitalize">{side === "admin" ? "EscrowShield team" : side}</span>
          {by && <span className="text-muted-foreground"> · @{by}</span>}
        </span>
        <span className="text-muted-foreground">{fmtDateTime(at)}</span>
      </p>
      {title && <p className="mt-1 font-medium text-navy-900">{title}</p>}
      <p className="mt-1 whitespace-pre-wrap text-slate-800">{text}</p>
      {files.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {files.map((f) => (
            <a key={f.id} href={f.url ?? "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border bg-white px-2 py-1 text-xs text-emerald-700 hover:underline">
              <FileText className="size-3.5" /> {f.fileName}
            </a>
          ))}
        </div>
      )}
    </li>
  );
}

function Chat({ txId, messages }: { txId: Id<"transactions">; messages: D["messages"] }) {
  const send = useMutation(api.adminDisputes.message);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Card title="Deal chat" description="Your messages appear to both parties as the EscrowShield team.">
      <div className="max-h-96 space-y-2 overflow-y-auto">
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages.</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cn("rounded-lg px-3 py-2 text-sm", m.side === "admin" ? "ml-8 border border-emerald-200 bg-emerald-50" : m.side === "buyer" ? "mr-8 bg-sky-50" : "mr-8 bg-surface")}>
              <p className="text-xs text-muted-foreground">
                <span className="font-semibold capitalize">{m.side === "admin" ? "EscrowShield" : m.side}</span> @{m.by} · {fmtDateTime(m.at)}
              </p>
              <p className="whitespace-pre-wrap">{m.body}</p>
            </div>
          ))
        )}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!body.trim()) return;
          setBusy(true);
          try {
            await send({ txId, body });
            setBody("");
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} placeholder="Message both parties" aria-label="Message" />
        <Button type="submit" disabled={busy || !body.trim()} className="self-end">
          <Send className="size-4" />
        </Button>
      </form>
    </Card>
  );
}
