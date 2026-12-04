"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useMutation } from "convex/react";
import { ArrowLeft, Lock, PauseCircle, PlayCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MonoValue, StatusPill } from "@/components/app/tx/bits";
import { fmtDateTime } from "@/components/admin/kyc/kyc-shared";
import { categoryLabel, FEE_PAYER_LABEL } from "@/lib/tx-format";
import { errorMessage } from "@/lib/convex-error";
import { Amount, Card, Empty, Facts, FormDialog, Loading, Tag, usd } from "./shared";
import { SettlePanel } from "./settle-panel";

type Detail = NonNullable<FunctionReturnType<typeof api.adminTransactions.get>>;

export function TxAdminDetail() {
  const id = useSearchParams().get("id") as Id<"transactions"> | null;
  const d = useAuthedQuery(api.adminTransactions.get, id ? { id } : "skip");

  if (!id) return <Empty>No transaction selected.</Empty>;
  if (d === undefined) return <Loading rows={4} />;
  if (d === null) return <Empty>Transaction not found.</Empty>;
  return <DetailView d={d} />;
}

function DetailView({ d }: { d: Detail }) {
  const hold = useMutation(api.adminTransactions.hold);
  const releaseHold = useMutation(api.adminTransactions.releaseHold);
  const sym = d.asset.symbol;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/transactions" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-navy-900">
          <ArrowLeft className="size-4" /> Transactions
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-navy-900">{d.ref}</h1>
          <StatusPill status={d.status} />
          {d.refundDue && <Tag tone="danger">Refund due</Tag>}
          {d.flags
            .filter((f) => !f.startsWith("remind"))
            .map((f) => (
              <Tag key={f} tone="warning">
                {f.replace(/_/g, " ")}
              </Tag>
            ))}
          <div className="ml-auto flex gap-2">
            {d.actions.hold && (
              <FormDialog
                trigger={
                  <Button variant="outline" size="sm">
                    <PauseCircle className="size-4" /> Hold
                  </Button>
                }
                title="Put this deal on hold"
                description="Freezes the deal and any payout until you release the hold. Both parties are told the deal is under review."
                tone="danger"
                fields={[{ name: "reason", label: "Internal reason", kind: "textarea" }]}
                submitLabel="Hold deal"
                success="Deal on hold"
                onSubmit={(v) => hold({ txId: d.id, reason: v.reason! })}
              />
            )}
            {d.actions.releaseHold && (
              <FormDialog
                trigger={
                  <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700">
                    <PlayCircle className="size-4" /> Release hold
                  </Button>
                }
                title="Release the hold"
                description={`The deal returns to "${d.statusBeforeHold?.replace(/_/g, " ")}".`}
                fields={[{ name: "reason", label: "Reason", kind: "textarea" }]}
                submitLabel="Release hold"
                success="Hold released"
                onSubmit={(v) => releaseHold({ txId: d.id, reason: v.reason! })}
              />
            )}
          </div>
        </div>
        <p className="mt-1 text-muted-foreground">
          {d.title} · {categoryLabel(d.category)} · created {fmtDateTime(d.createdAt)}
        </p>
        {d.holdReason && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <Lock className="mr-1 inline size-4" /> On hold: {d.holdReason}
          </p>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title="Settlement" description="Amounts come from the frozen quote and are credited to the parties' balances.">
            {d.money.amountReceived ? (
              <SettlePanel
                txId={d.id}
                symbol={sym}
                network={d.asset.network}
                kinds={d.actions.settleKinds}
                preview={d.preview}
                settlements={d.settlements}
                canCancel={d.actions.cancelPrepared}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No payment has been confirmed yet.</p>
            )}
          </Card>

          <Card title="Money">
            <Facts
              items={[
                ["Price", usd(d.money.priceUsdCents)],
                ["Fee", `${usd(d.money.feeUsdCents)} · ${FEE_PAYER_LABEL[d.money.feePayer]} (buyer ${usd(d.money.buyerFeeUsdCents)}, seller ${usd(d.money.sellerFeeUsdCents)})`],
                ["Asset", `${sym} on ${d.asset.network}`],
                ["Quote", d.money.quote ? `${d.money.quote.amountDue} ${sym} at $${d.money.quote.usdPerUnit} · expires ${fmtDateTime(d.money.quote.expiresAt)}` : null],
                ["Received", <Amount key="r" value={d.money.amountReceived} symbol={sym} />],
                ["Platform fee (units)", <Amount key="f" value={d.money.platformFee} symbol={sym} />],
                ["Paid out to seller", <Amount key="p" value={d.money.payoutAmount} symbol={sym} />],
                ["Refunded to buyer", <Amount key="b" value={d.money.refundAmount} symbol={sym} />],
              ]}
            />
          </Card>

          <Card title="Addresses & hashes">
            <Facts
              items={[
                ["Company receiving", d.addresses.receiving && <MonoValue value={d.addresses.receiving} href={d.addresses.receivingUrl ?? undefined} />],
                // Only deals from before in-app balances locked payout/refund addresses.
                ...(d.addresses.sellerPayout
                  ? ([["Seller payout (legacy)", <MonoValue key="sp" value={d.addresses.sellerPayout} href={d.addresses.sellerPayoutUrl ?? undefined} />]] as [string, React.ReactNode][])
                  : []),
                ...(d.addresses.buyerRefund
                  ? ([["Buyer refund (legacy)", <MonoValue key="br" value={d.addresses.buyerRefund} href={d.addresses.buyerRefundUrl ?? undefined} />]] as [string, React.ReactNode][])
                  : []),
                ["Payment hash", d.hashes.payment && <MonoValue value={d.hashes.payment} href={d.hashes.paymentUrl ?? undefined} />],
                ["Payout hash", d.hashes.payout && <MonoValue value={d.hashes.payout} href={d.hashes.payoutUrl ?? undefined} />],
                ["Refund hash", d.hashes.refund && <MonoValue value={d.hashes.refund} href={d.hashes.refundUrl ?? undefined} />],
              ]}
            />
          </Card>

          <Card title="Activity">
            <ol className="space-y-3">
              {[...d.events].reverse().map((e) => (
                <li key={e.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-navy-300" />
                  <div className="min-w-0">
                    <p>
                      <span className="font-medium text-navy-900">{e.type.replace(/_/g, " ")}</span>
                      {e.to && e.from !== e.to && (
                        <span className="text-muted-foreground">
                          {" "}
                          · {e.from?.replace(/_/g, " ")} → {e.to.replace(/_/g, " ")}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {e.actorType === "system" ? "system" : `${e.actorType === "admin" ? "admin " : ""}@${e.actor ?? "?"}`} · {fmtDateTime(e.at)}
                    </p>
                    {e.data && <pre className="mt-1 overflow-x-auto rounded bg-surface p-2 text-[11px] text-slate-600">{JSON.stringify(e.data, null, 1)}</pre>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          {d.risks.length > 0 && (
            <Card title="Risk flags" actions={<Link href="/admin/risk" className="text-sm font-medium text-emerald-700 hover:underline">Risk page</Link>}>
              <ul className="space-y-2 text-sm">
                {d.risks.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2">
                    <span className={r.resolved ? "text-muted-foreground line-through" : "text-navy-900"}>{r.rule.replace(/_/g, " ")}</span>
                    <Tag tone={r.resolved ? "neutral" : r.severity === "high" ? "danger" : r.severity === "medium" ? "warning" : "info"}>{r.resolved ? "resolved" : r.severity}</Tag>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Notes txId={d.id} notes={d.notes} />

          <Card title="Parties">
            <div className="space-y-4 text-sm">
              {(["seller", "buyer"] as const).map((role) => {
                const u = d[role];
                return (
                  <div key={role}>
                    <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{role}</p>
                    {u ? (
                      <>
                        <p className="font-medium text-navy-900">
                          @{u.username} <span className="font-normal text-muted-foreground">{u.email}</span>
                        </p>
                        <p className="text-muted-foreground">
                          KYC {u.kycStatus} · tier {u.tier} · {u.status} · {u.completedCount} completed
                        </p>
                        {u.kycStatus === "approved" && <TierControl userId={u.id} username={u.username} tier={u.tier} />}
                      </>
                    ) : (
                      <p className="text-muted-foreground">Not joined{role === "buyer" && d.inviteEmail ? ` (invited ${d.inviteEmail})` : ""}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card title="Holdings ledger">
            {d.ledger.length === 0 ? (
              <p className="text-sm text-muted-foreground">No money in or out yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {d.ledger.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2">
                    <span>
                      <Tag tone={l.direction === "in" ? "success" : "info"}>{l.direction}</Tag> <span className="text-muted-foreground">{l.note ?? l.refType}</span>
                    </span>
                    <Amount value={l.amount} symbol={sym} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {d.deliveries.length > 0 && (
            <Card title="Delivery">
              {d.deliveries.map((x, i) => (
                <div key={i} className="space-y-1 text-sm">
                  <p className="font-medium">{x.method.replace(/_/g, " ")} · {fmtDateTime(x.at)}</p>
                  <p className="whitespace-pre-wrap text-slate-700">{x.notes}</p>
                  {x.txHash && <MonoValue value={x.txHash} />}
                  {x.files.map((f) => (
                    <a key={f.id} href={f.url ?? "#"} target="_blank" rel="noreferrer" className="block text-emerald-700 hover:underline">
                      {f.fileName}
                    </a>
                  ))}
                </div>
              ))}
            </Card>
          )}

          {d.disputes.length > 0 && (
            <Card
              title="Disputes"
              actions={
                d.disputeId && (
                  <Link href={`/admin/disputes/view?id=${d.disputeId}`} className="text-sm font-medium text-emerald-700 hover:underline">
                    Open workspace
                  </Link>
                )
              }
            >
              {d.disputes.map((x, i) => (
                <div key={i} className="space-y-1 text-sm">
                  <p className="font-medium">
                    {x.reason.replace(/_/g, " ")} by @{x.by} · <Tag tone={x.status === "resolved" ? "success" : "danger"}>{x.status}</Tag>
                    {x.outcome && <span className="ml-1 text-muted-foreground">→ {x.outcome}</span>}
                  </p>
                  <p className="whitespace-pre-wrap text-slate-700">{x.description}</p>
                </div>
              ))}
            </Card>
          )}

          <Card title="Terms versions">
            <ul className="space-y-2 text-sm">
              {d.versions.map((x) => (
                <li key={x.version} className="flex justify-between gap-2">
                  <span>
                    v{x.version} by @{x.by} · <span className="text-muted-foreground">{x.status}</span>
                  </span>
                  <span className="tabular-nums">{usd(x.priceUsdCents)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Notes({ txId, notes }: { txId: Id<"transactions">; notes: Detail["notes"] }) {
  const add = useMutation(api.adminTransactions.addNote);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setPending(true);
    try {
      await add({ txId, body });
      setBody("");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card title="Internal notes" description="Only admins see these.">
      <form onSubmit={submit} className="space-y-2">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} placeholder="Add a note for the team" aria-label="New note" />
        <Button type="submit" size="sm" disabled={pending || !body.trim()}>
          <Send className="size-4" /> Add note
        </Button>
      </form>
      {notes.length > 0 && (
        <ul className="mt-4 space-y-3 border-t pt-4">
          {[...notes].reverse().map((n) => (
            <li key={n.id} className="text-sm">
              <p className="whitespace-pre-wrap text-slate-800">{n.body}</p>
              <p className="text-xs text-muted-foreground">
                @{n.by} · {fmtDateTime(n.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function TierControl({ userId, username, tier }: { userId: Id<"users">; username: string; tier: number }) {
  const setTier = useMutation(api.adminRisk.setTier);
  return (
    <FormDialog
      trigger={
        <button type="button" className="mt-1 text-xs font-medium text-emerald-700 hover:underline">
          Change tier
        </button>
      }
      title={`Change the tier of @${username}`}
      description="Tiers 1–3 use the standard limits. Tier 4 needs custom limits in whole US dollars (per deal ≤ held ≤ monthly)."
      fields={[
        { name: "tier", label: "Tier (1–4)", defaultValue: String(tier), inputMode: "decimal" },
        { name: "perTx", label: "Tier 4: per deal (USD)", optional: true, inputMode: "decimal" },
        { name: "held", label: "Tier 4: held at once (USD)", optional: true, inputMode: "decimal" },
        { name: "monthly", label: "Tier 4: 30-day volume (USD)", optional: true, inputMode: "decimal" },
        { name: "reason", label: "Reason", kind: "textarea" },
      ]}
      submitLabel="Save tier"
      success="Tier updated"
      onSubmit={(v) => {
        const t = Number(v.tier);
        return setTier({
          userId,
          tier: t,
          reason: v.reason!,
          customLimits: t === 4 ? { perTx: Number(v.perTx), held: Number(v.held), monthly: Number(v.monthly) } : undefined,
        });
      }}
    />
  );
}
