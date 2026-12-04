"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "convex/react";
import { ArrowUpFromLine, ExternalLink, Landmark, Loader2, Plus, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/auth/form-bits";
import { MonoValue } from "@/components/app/tx/bits";
import { errorMessage } from "@/lib/convex-error";
import { networkShort } from "@/lib/format";
import { fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";

type Bal = NonNullable<ReturnType<typeof useAuthedQuery<typeof api.withdrawals.balances>>>[number];

const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
/** Crypto amount → USD cents at the live price. */
const toUsdCents = (amount: number, usdPerUnit: string | null) => (usdPerUnit ? Math.round(amount * Number(usdPerUnit) * 100) : null);
/** Trim a crypto amount to the asset's decimals (and ≤ 8 for display), never rounding up. */
function trimAmount(n: number, decimals: number) {
  const d = Math.min(decimals, 8);
  const f = 10 ** d;
  return (Math.floor(n * f) / f).toFixed(d).replace(/\.?0+$/, "");
}

function WithdrawDialog({ b }: { b: Bal }) {
  const request = useMutation(api.withdrawals.request);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"crypto" | "usd">("crypto");
  const [value, setValue] = useState("");
  const [walletId, setWalletId] = useState<string>(b.wallets[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const n = Number(value.replace(/[,\s$]/g, ""));
  const valid = Number.isFinite(n) && n > 0;
  // The amount always settles in crypto; USD entry converts at the live price.
  const cryptoAmount = !valid ? null : mode === "crypto" ? value.replace(/[,\s]/g, "") : b.usdPerUnit ? trimAmount(n / Number(b.usdPerUnit), b.decimals) : null;
  const usdEquivalent = !valid ? null : mode === "crypto" ? toUsdCents(n, b.usdPerUnit) : Math.round(n * 100);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!walletId) return setError("Add a payout wallet for this coin first.");
    if (!cryptoAmount) return setError("Enter an amount.");
    setPending(true);
    setError(null);
    try {
      await request({ assetKey: b.assetKey, amount: cryptoAmount, walletId: walletId as Id<"payoutWallets"> });
      toast.success("Withdrawal requested. We'll email you when it's sent.");
      setOpen(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setValue("");
          setError(null);
          setWalletId(b.wallets[0]?.id ?? "");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={Number(b.available) <= 0}>
          <ArrowUpFromLine className="size-4" /> Withdraw
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>
              Withdraw {b.symbol} <span className="font-normal text-muted-foreground">· {networkShort(b.network)}</span>
            </DialogTitle>
            <DialogDescription>
              {b.available} {b.symbol} available. Our team sends every withdrawal by hand, usually within [REVIEW TIME]. The blockchain network fee is deducted from the amount.
            </DialogDescription>
          </DialogHeader>

          {b.wallets.length === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              You haven&apos;t saved a {b.symbol} wallet on {networkShort(b.network)} yet.{" "}
              <Link href="/app/wallets" className="font-medium underline">
                Add one
              </Link>{" "}
              to withdraw.
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="wd-wallet">To wallet</Label>
              <select id="wd-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)} className="h-11 w-full rounded-md border bg-white px-3 text-sm">
                {b.wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label} · {w.address.slice(0, 8)}…{w.address.slice(-6)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="wd-amount">Amount</Label>
              <div role="radiogroup" aria-label="Enter amount in" className="inline-flex rounded-md border p-0.5 text-xs">
                {(["crypto", "usd"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    disabled={m === "usd" && !b.usdPerUnit}
                    onClick={() => {
                      setMode(m);
                      setValue("");
                    }}
                    className={cn("rounded px-2 py-0.5 font-medium", mode === m ? "bg-navy-900 text-white" : "text-muted-foreground")}
                  >
                    {m === "crypto" ? b.symbol : "USD"}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <Input id="wd-amount" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ""))} placeholder={mode === "usd" ? "100.00" : "0.0"} className="h-11 font-mono" />
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => {
                  setMode("crypto");
                  setValue(b.available);
                }}
              >
                Max
              </Button>
            </div>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {mode === "crypto"
                ? usdEquivalent !== null && `≈ ${usd(usdEquivalent)} at today's price`
                : cryptoAmount && `= ${cryptoAmount} ${b.symbol} at today's price (updates live)`}
              {(b.limits.min || b.limits.max) && (
                <span className="block">
                  {b.limits.min && `Minimum ${b.limits.min} ${b.symbol}. `}
                  {b.limits.max && `Maximum ${b.limits.max} ${b.symbol} per withdrawal.`}
                </span>
              )}
            </p>
          </div>

          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || b.wallets.length === 0} className="bg-emerald-600 text-white hover:bg-emerald-700">
              {pending && <Loader2 className="size-4 animate-spin" />} Request withdrawal
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const W_STATUS = {
  requested: { label: "Being reviewed", tone: "bg-amber-50 text-amber-900 ring-amber-200" },
  paid: { label: "Sent", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  rejected: { label: "Not sent", tone: "bg-red-50 text-red-800 ring-red-200" },
  cancelled: { label: "Cancelled", tone: "bg-slate-100 text-slate-700 ring-slate-200" },
} as const;

const CREDIT_LABEL: Record<string, string> = { deal_payout: "Payment received", deal_refund: "Refund", overpay_refund: "Overpayment returned" };

function History() {
  const h = useAuthedQuery(api.withdrawals.history);
  const cancel = useMutation(api.withdrawals.cancel);
  if (!h) return <Skeleton className="h-48 w-full rounded-2xl" />;
  if (h.withdrawals.length === 0 && h.credits.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="rounded-2xl border bg-white p-5">
        <h2 className="font-semibold text-navy-900">Withdrawals</h2>
        {h.withdrawals.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No withdrawals yet.</p>
        ) : (
          <ul className="mt-3 divide-y">
            {h.withdrawals.map((w) => (
              <li key={w.id} className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium text-navy-900">
                    {w.amount} {w.symbol}
                  </span>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", W_STATUS[w.status].tone)}>{W_STATUS[w.status].label}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {fmtDateTime(w.requestedAt)} · to {w.destination.slice(0, 8)}…{w.destination.slice(-6)}
                </p>
                {w.status === "paid" && (
                  <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    {w.received} {w.symbol} received{w.networkFee ? ` (network fee ${w.networkFee})` : ""} ·
                    {w.txUrl ? (
                      <a href={w.txUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-700 hover:underline">
                        view transaction <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      w.txHash && <MonoValue value={w.txHash} />
                    )}
                  </p>
                )}
                {w.status === "rejected" && w.rejectReason && <p className="text-xs text-red-800">{w.rejectReason}</p>}
                {w.status === "requested" && (
                  <button
                    type="button"
                    onClick={() => void cancel({ id: w.id as Id<"withdrawals"> }).then(() => toast.success("Withdrawal cancelled; the amount is back in your balance."))}
                    className="text-xs font-medium text-muted-foreground hover:text-red-700"
                  >
                    Cancel request
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-2xl border bg-white p-5">
        <h2 className="font-semibold text-navy-900">Money added</h2>
        {h.credits.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="mt-3 divide-y">
            {h.credits.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-medium text-navy-900">{CREDIT_LABEL[c.kind] ?? c.kind}</p>
                  {c.tx && (
                    <Link href={`/app/transactions/${c.tx.id}`} className="block truncate text-xs text-emerald-700 hover:underline">
                      {c.tx.ref} · {c.tx.title}
                    </Link>
                  )}
                  <p className="text-xs text-muted-foreground">{fmtDateTime(c.at)}</p>
                </div>
                <span className="shrink-0 font-mono font-semibold text-emerald-700">
                  +{c.amount} {c.symbol}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** /app/balance: in-app balances with live USD values, withdrawals and history (money model v3). */
export function BalancePage() {
  const balances = useAuthedQuery(api.withdrawals.balances);
  const totalUsd = balances?.reduce((s, b) => s + (b.availableUsdCents ?? 0) + (b.pendingUsdCents ?? 0), 0) ?? 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Balance</h1>
          <p className="mt-1 text-muted-foreground">Money from completed deals and refunds. Withdraw it to one of your saved wallets whenever you like.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/app/wallets">
            <Wallet className="size-4" /> Payout wallets
          </Link>
        </Button>
      </div>

      {balances === undefined ? (
        <Skeleton className="h-40 w-full rounded-2xl" />
      ) : balances.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-2xl border bg-white px-6 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <Landmark className="size-6" />
          </span>
          <p className="font-medium text-navy-900">Your balance is empty</p>
          <p className="max-w-sm text-sm text-muted-foreground">When a deal completes, or you&apos;re refunded, the money appears here, ready to withdraw.</p>
          <Button asChild className="mt-2 bg-emerald-600 text-white hover:bg-emerald-700">
            <Link href="/app/transactions/new">
              <Plus className="size-4" /> Start a transaction
            </Link>
          </Button>
        </section>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Total ≈ <span className="font-semibold text-navy-900">{usd(totalUsd)}</span> at today&apos;s prices (updates live).
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {balances.map((b) => (
              <section key={b.assetKey} className="flex flex-col rounded-2xl border bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-navy-900">{b.symbol}</p>
                    <p className="text-xs text-muted-foreground">
                      {b.name} · {networkShort(b.network)}
                    </p>
                  </div>
                  <WithdrawDialog b={b} />
                </div>
                <p className="mt-4 font-mono text-2xl font-bold text-navy-900 tabular-nums">{b.available}</p>
                <p className="text-sm text-muted-foreground">
                  {b.availableUsdCents !== null ? `≈ ${usd(b.availableUsdCents)}` : "Price unavailable"}
                  {b.usdPerUnit && <span className="text-xs"> · 1 {b.symbol} = ${Number(b.usdPerUnit).toLocaleString("en-US", { maximumFractionDigits: 6 })}</span>}
                </p>
                {Number(b.pending) > 0 && (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {b.pending} {b.symbol} being withdrawn{b.pendingUsdCents !== null ? ` (≈ ${usd(b.pendingUsdCents)})` : ""}
                  </p>
                )}
              </section>
            ))}
          </div>
        </>
      )}

      <History />
    </div>
  );
}
