"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, Empty, Facts, FormDialog, Loading, PageHeader, Tag, usd } from "@/components/admin/money/shared";
import { fmtDateTime } from "@/lib/tx-format";
import { AddAssetDialog } from "./add-asset-dialog";
import { cn } from "@/lib/utils";

const REASON = { name: "reason", label: "Reason (audit log)", kind: "textarea" as const };
const toCents = (s: string | undefined) => Math.round(Number((s ?? "").replace(/[,$\s]/g, "")) * 100);

// ───────────────────────── Assets ─────────────────────────

type AssetRow = NonNullable<ReturnType<typeof useAuthedQuery<typeof api.adminPlatform.assets>>>[number];

/** Remove: deletes a never-used asset, archives a used one (the dialog says which, up front). */
function RemoveAsset({ a }: { a: AssetRow }) {
  const check = useAuthedQuery(api.adminPlatform.removalCheck, { key: a.key });
  const removeAsset = useMutation(api.adminPlatform.removeAsset);
  const blocked = !!check?.inProgress;
  return (
    <FormDialog
      trigger={
        <Button variant="ghost" size="sm" className="text-red-700 hover:bg-red-50 hover:text-red-800">
          Remove
        </Button>
      }
      title={`Remove ${a.symbol} on ${a.network}`}
      description={
        !check
          ? "Checking where this asset is used…"
          : blocked
            ? `${check.inProgress} deal${check.inProgress === 1 ? " is" : "s are"} still in progress with this asset, so it can't be removed yet. Disable it so no new deals use it, and remove it once they finish.`
            : check.willArchive
              ? `It was used by ${check.deals} finished deal${check.deals === 1 ? "" : "s"}, so it will be archived rather than deleted: hidden and unusable, but receipts, reports and holdings stay correct. You can restore it later.${check.drafts ? ` ${check.drafts} draft${check.drafts === 1 ? "" : "s"} using it will be deleted.` : ""} Saved payout wallets for it are removed.`
              : `It has never been used, so it will be deleted.${check.drafts ? ` ${check.drafts} draft${check.drafts === 1 ? "" : "s"} using it will be deleted too.` : ""} Saved payout wallets for it are removed.`
      }
      tone="danger"
      fields={blocked || !check ? [] : [REASON]}
      submitLabel={check?.willArchive ? "Archive asset" : "Delete asset"}
      success={check?.willArchive ? "Asset archived" : "Asset deleted"}
      onSubmit={async (v) => {
        if (blocked || !check) throw new ConvexError({ message: "This asset can't be removed while deals using it are in progress." });
        await removeAsset({ key: a.key, reason: v.reason! });
      }}
    />
  );
}

function ArchivedAssets({ rows }: { rows: AssetRow[] }) {
  const restore = useMutation(api.adminPlatform.restoreAsset);
  if (rows.length === 0) return null;
  return (
    <Card title={`Archived (${rows.length})`} description="Removed assets that past deals still refer to. Restore one to use it again.">
      <ul className="divide-y">
        {rows.map((a) => (
          <li key={a.key} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="text-sm">
              <span className="font-medium text-navy-900">{a.symbol}</span> <span className="text-muted-foreground">· {a.network} · {a.key}</span>
            </span>
            <FormDialog
              trigger={
                <Button variant="outline" size="sm">
                  Restore
                </Button>
              }
              title={`Restore ${a.symbol} on ${a.network}`}
              description="It comes back disabled. Check its receiving address before enabling it."
              fields={[REASON]}
              submitLabel="Restore"
              success="Asset restored"
              onSubmit={(v) => restore({ key: a.key, reason: v.reason! })}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function AssetsAdmin() {
  const all = useAuthedQuery(api.adminPlatform.assets);
  const update = useMutation(api.adminPlatform.updateAsset);
  const setTickers = useMutation(api.adminPlatform.setPriceTickers);
  const setLimits = useMutation(api.adminWithdrawals.setLimits);
  const rows = all?.filter((a) => !a.archived);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Crypto assets"
        description="Which coins and networks buyers can pay with, the company address each payment goes to, and deal size limits."
        actions={<AddAssetDialog />}
      />
      {rows === undefined ? (
        <Loading rows={4} />
      ) : rows.length === 0 ? (
        <Card>
          <Empty>No assets yet. Add one to let buyers pay.</Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {rows.map((a) => (
            <Card
              key={a.key}
              title={
                <span className="flex items-center gap-2">
                  {a.symbol} <span className="font-normal text-muted-foreground">· {a.network}</span>
                  <Tag tone={a.enabled ? "success" : "neutral"}>{a.enabled ? "Enabled" : "Disabled"}</Tag>
                </span>
              }
              description={a.name}
              actions={
                <FormDialog
                  trigger={
                    <Button variant="outline" size="sm" className={a.enabled ? "" : "bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white"}>
                      {a.enabled ? "Disable" : "Enable"}
                    </Button>
                  }
                  title={`${a.enabled ? "Disable" : "Enable"} ${a.symbol} on ${a.network}`}
                  description={
                    a.enabled
                      ? "New deals can't choose it. Deals already using it carry on, and their payment pages keep working."
                      : "Buyers can choose it for new deals. Check the receiving address first."
                  }
                  tone={a.enabled ? "danger" : "default"}
                  fields={[REASON]}
                  submitLabel={a.enabled ? "Disable" : "Enable"}
                  success={`${a.symbol} ${a.enabled ? "disabled" : "enabled"}`}
                  onSubmit={(v) => update({ key: a.key, enabled: !a.enabled, reason: v.reason! })}
                />
              }
            >
              <Facts
                items={[
                  [
                    "Receiving address",
                    a.receivingAddress ? (
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-mono text-xs" title={a.receivingAddress}>
                          {a.receivingAddress}
                        </span>
                        {a.addressUrl && (
                          <a href={a.addressUrl} target="_blank" rel="noopener noreferrer" aria-label="Open in explorer" className="shrink-0 text-emerald-700">
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                      </span>
                    ) : (
                      <span className="text-amber-700">Not set</span>
                    ),
                  ],
                  ...(a.memoRequired || a.receivingMemo ? ([["Memo / tag", a.receivingMemo ?? <span className="text-amber-700">Required, not set</span>]] as [string, React.ReactNode][]) : []),
                  ["Deal size", `${usd(a.minUsdCents)} – ${usd(a.maxUsdCents)}`],
                  [
                    "Withdrawals",
                    a.withdrawMin || a.withdrawMax
                      ? `${a.withdrawMin ? `min ${a.withdrawMin}` : "no min"} · ${a.withdrawMax ? `max ${a.withdrawMax}` : "no max"} ${a.symbol}`
                      : "No limits set",
                  ],
                  [
                    "Price",
                    a.usd ? (
                      `$${Number(a.usd).toLocaleString("en-US", { maximumFractionDigits: 6 })}${a.priceUpdatedAt ? ` · ${fmtDateTime(a.priceUpdatedAt)}` : ""}`
                    ) : (
                      <span key="np" className="text-amber-700">No price yet (refreshes every minute)</span>
                    ),
                  ],
                  ["Awaiting payment", `${a.awaitingPayment} ${a.awaitingPayment === 1 ? "deal" : "deals"}`],
                ]}
              />
              <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
                <FormDialog
                  trigger={
                    <Button variant="ghost" size="sm">
                      Change address
                    </Button>
                  }
                  title={`Receiving address: ${a.symbol} on ${a.network}`}
                  description={
                    <>
                      New payment pages show this address. Deals already showing an address keep it, so check that wallet too until they&apos;re paid
                      {a.awaitingPayment ? ` (${a.awaitingPayment} waiting now)` : ""}. Double-check the address: payments sent to a wrong address are lost.
                    </>
                  }
                  fields={[
                    { name: "address", label: "Company wallet address", mono: true, defaultValue: a.receivingAddress ?? "" },
                    ...(a.memoRequired || a.receivingMemo ? [{ name: "memo", label: "Memo / tag", mono: true, defaultValue: a.receivingMemo ?? "", optional: !a.memoRequired }] : []),
                    REASON,
                  ]}
                  tone="danger"
                  submitLabel="Save address"
                  success="Receiving address saved"
                  onSubmit={(v) => update({ key: a.key, receivingAddress: v.address, receivingMemo: v.memo, reason: v.reason! })}
                />
                <FormDialog
                  trigger={
                    <Button variant="ghost" size="sm">
                      Change limits
                    </Button>
                  }
                  title={`Deal size limits: ${a.symbol} on ${a.network}`}
                  description="In US dollars. Applies to new deals."
                  fields={[
                    { name: "min", label: "Minimum deal (USD)", defaultValue: String(a.minUsdCents / 100), inputMode: "decimal" },
                    { name: "max", label: "Maximum deal (USD)", defaultValue: String(a.maxUsdCents / 100), inputMode: "decimal" },
                    REASON,
                  ]}
                  submitLabel="Save limits"
                  success="Limits saved"
                  onSubmit={(v) => update({ key: a.key, minUsdCents: toCents(v.min), maxUsdCents: toCents(v.max), reason: v.reason! })}
                />
                <FormDialog
                  trigger={
                    <Button variant="ghost" size="sm">
                      Withdrawal limits
                    </Button>
                  }
                  title={`Withdrawal limits: ${a.symbol} on ${a.network}`}
                  description={`In ${a.symbol}. Users can't request less than the minimum or more than the maximum in one withdrawal. Leave a field empty for no limit.`}
                  fields={[
                    { name: "min", label: `Minimum (${a.symbol})`, optional: true, inputMode: "decimal", defaultValue: a.withdrawMin ?? "" },
                    { name: "max", label: `Maximum (${a.symbol})`, optional: true, inputMode: "decimal", defaultValue: a.withdrawMax ?? "" },
                    REASON,
                  ]}
                  submitLabel="Save limits"
                  success="Withdrawal limits saved"
                  onSubmit={(v) => setLimits({ key: a.key, min: v.min || undefined, max: v.max || undefined, reason: v.reason! })}
                />
                <FormDialog
                  trigger={
                    <Button variant="ghost" size="sm">
                      Price tickers
                    </Button>
                  }
                  title={`Price feed: ${a.symbol}`}
                  description="Exchange tickers used to price this coin in US dollars. Coinbase is tried first, then Kraken, then OKX."
                  fields={[
                    { name: "coinbase", label: "Coinbase ticker", mono: true, optional: true, defaultValue: a.priceTickers?.coinbase ?? "", placeholder: `${a.symbol}-USD` },
                    { name: "kraken", label: "Kraken ticker", mono: true, optional: true, defaultValue: a.priceTickers?.kraken ?? "", placeholder: `${a.symbol}USD` },
                    { name: "okx", label: "OKX ticker", mono: true, optional: true, defaultValue: a.priceTickers?.okx ?? "", placeholder: `${a.symbol}-USDT` },
                    REASON,
                  ]}
                  submitLabel="Save tickers"
                  success="Tickers saved; the price refreshes within a minute"
                  onSubmit={(v) => setTickers({ key: a.key, tickers: { coinbase: v.coinbase || undefined, kraken: v.kraken || undefined, okx: v.okx || undefined }, reason: v.reason! })}
                />
                <span className="flex-1" />
                <RemoveAsset a={a} />
              </div>
            </Card>
          ))}
        </div>
      )}
      {all && <ArchivedAssets rows={all.filter((a) => a.archived)} />}
    </div>
  );
}

// ───────────────────────── Fees ─────────────────────────

type Band = { fromUsdCents: number; toUsdCents: number | null; pctBps: number; minFeeUsdCents: number };

function BandsTable({ bands }: { bands: Band[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs tracking-wide text-muted-foreground uppercase">
          <th className="py-2 pr-4 font-medium">Deal price</th>
          <th className="py-2 pr-4 text-right font-medium">Fee</th>
          <th className="py-2 text-right font-medium">Minimum fee</th>
        </tr>
      </thead>
      <tbody>
        {bands.map((b) => (
          <tr key={b.fromUsdCents} className="border-b last:border-0">
            <td className="py-2.5 pr-4 tabular-nums">{b.toUsdCents === null ? `${usd(b.fromUsdCents)} and above` : `${usd(b.fromUsdCents)} – ${usd(b.toUsdCents - 1)}`}</td>
            <td className="py-2.5 pr-4 text-right font-medium tabular-nums">{(b.pctBps / 100).toFixed(2)}%</td>
            <td className="py-2.5 text-right tabular-nums">{usd(b.minFeeUsdCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Draft = { from: string; pct: string; min: string };

/** Editor for a whole new schedule: each row is where a band starts; the next row's start ends it. */
function ScheduleEditor({ initial, onDone }: { initial: Band[]; onDone: () => void }) {
  const publish = useMutation(api.adminPlatform.publishFees);
  const [rows, setRows] = useState<Draft[]>(initial.map((b) => ({ from: String(b.fromUsdCents / 100), pct: String(b.pctBps / 100), min: String(b.minFeeUsdCents / 100) })));
  const [when, setWhen] = useState<"now" | "later">("now");
  const [date, setDate] = useState("");
  const set = (i: number, k: keyof Draft, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const bands = rows
    .map((r) => ({ fromUsdCents: toCents(r.from), pctBps: Math.round(Number(r.pct) * 100), minFeeUsdCents: toCents(r.min) }))
    .sort((a, b) => a.fromUsdCents - b.fromUsdCents)
    .map((b, i, all) => ({ ...b, toUsdCents: all[i + 1]?.fromUsdCents }));

  return (
    <Card title="New fee schedule" description="Replaces the whole schedule. Deals keep the fee set when their terms were agreed.">
      <div className="space-y-3">
        <div className="hidden grid-cols-[1fr_1fr_1fr_40px] gap-2 text-xs font-medium text-muted-foreground uppercase sm:grid">
          <span>Band starts at (USD)</span>
          <span>Fee (%)</span>
          <span>Minimum fee (USD)</span>
          <span />
        </div>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_1fr_40px] items-center gap-2">
            <Input aria-label={`Band ${i + 1} start`} value={r.from} inputMode="decimal" onChange={(e) => set(i, "from", e.target.value)} disabled={i === 0} className="h-10" />
            <Input aria-label={`Band ${i + 1} fee percent`} value={r.pct} inputMode="decimal" onChange={(e) => set(i, "pct", e.target.value)} className="h-10" />
            <Input aria-label={`Band ${i + 1} minimum fee`} value={r.min} inputMode="decimal" onChange={(e) => set(i, "min", e.target.value)} className="h-10" />
            <Button type="button" variant="ghost" size="icon" aria-label="Remove band" disabled={rows.length === 1 || i === 0} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" disabled={rows.length >= 10} onClick={() => setRows((x) => [...x, { from: "", pct: x[x.length - 1]?.pct ?? "", min: x[x.length - 1]?.min ?? "" }])}>
          <Plus className="size-4" /> Add band
        </Button>
      </div>

      <div className="mt-6 space-y-3 border-t pt-5">
        <Label>Takes effect</Label>
        <div className="flex flex-wrap items-center gap-2">
          {(["now", "later"] as const).map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={when === w}
              onClick={() => setWhen(w)}
              className={cn("rounded-lg border px-3 py-1.5 text-sm font-medium", when === w ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "bg-white text-muted-foreground")}
            >
              {w === "now" ? "Immediately" : "On a date"}
            </button>
          ))}
          {when === "later" && <Input type="datetime-local" aria-label="Start time" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 w-auto" />}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <FormDialog
          trigger={<Button className="bg-emerald-600 text-white hover:bg-emerald-700">Review and publish</Button>}
          title="Publish this fee schedule?"
          description={when === "now" ? "It applies to every deal whose terms are set from now on." : `It starts ${date ? new Date(date).toLocaleString("en-GB") : "on the chosen date"}.`}
          fields={[REASON]}
          submitLabel="Publish"
          success="Fee schedule published"
          onSubmit={async (v) => {
            await publish({ bands: bands.map((b) => ({ ...b, toUsdCents: b.toUsdCents ?? undefined })), effectiveFrom: when === "later" && date ? new Date(date).getTime() : undefined, reason: v.reason! });
            onDone();
          }}
        >
          <BandsTable bands={bands.map((b) => ({ ...b, toUsdCents: b.toUsdCents ?? null }))} />
        </FormDialog>
      </div>
    </Card>
  );
}

export function FeesAdmin() {
  const s = useAuthedQuery(api.adminPlatform.feeSchedules);
  const cancel = useMutation(api.adminPlatform.cancelScheduledFees);
  const [editing, setEditing] = useState(false);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees"
        description="One percentage per deal-price band, with a minimum fee. Shown on the public Fees page and calculator."
        actions={!editing && s && <Button onClick={() => setEditing(true)} className="bg-emerald-600 text-white hover:bg-emerald-700">New schedule</Button>}
      />
      {s === undefined ? (
        <Loading rows={3} />
      ) : (
        <>
          {editing && <ScheduleEditor initial={s.upcoming[s.upcoming.length - 1]?.bands ?? s.current?.bands ?? [{ fromUsdCents: 0, toUsdCents: null, pctBps: 300, minFeeUsdCents: 1000 }]} onDone={() => setEditing(false)} />}
          <Card title="In force now" description={s.current ? (s.current.effectiveFrom > 0 ? `Since ${fmtDateTime(s.current.effectiveFrom)}` : "Since launch") : undefined}>
            {s.current ? <BandsTable bands={s.current.bands} /> : <Empty>No fee schedule. Deals can&apos;t be created until one is published.</Empty>}
          </Card>
          {s.upcoming.map((u) => (
            <Card
              key={u.effectiveFrom}
              title={<span className="flex items-center gap-2">Scheduled <Tag tone="info">{fmtDateTime(u.effectiveFrom)}</Tag></span>}
              actions={
                <FormDialog
                  trigger={<Button variant="outline" size="sm">Withdraw</Button>}
                  title="Withdraw this scheduled schedule?"
                  fields={[REASON]}
                  tone="danger"
                  submitLabel="Withdraw"
                  success="Scheduled change withdrawn"
                  onSubmit={(v) => cancel({ effectiveFrom: u.effectiveFrom, reason: v.reason! })}
                />
              }
            >
              <BandsTable bands={u.bands} />
            </Card>
          ))}
          {s.past.length > 0 && (
            <details className="rounded-xl border bg-white">
              <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-navy-900">Earlier schedules ({s.past.length})</summary>
              <div className="space-y-6 border-t p-5">
                {s.past.map((p) => (
                  <div key={p.effectiveFrom}>
                    <p className="mb-2 text-xs text-muted-foreground">From {p.effectiveFrom > 0 ? fmtDateTime(p.effectiveFrom) : "launch"}</p>
                    <BandsTable bands={p.bands} />
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
