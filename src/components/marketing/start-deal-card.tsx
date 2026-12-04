"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { ArrowRight, Info, Loader2 } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { networkShort } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type Role = "buying" | "selling";

function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-xl bg-muted p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("rounded-lg px-3 py-2 text-sm font-medium transition-colors", value === o.value ? "bg-white text-navy-900 shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Live crypto amount for a USD price, rounded for display (≤ 8 decimals). */
function cryptoFor(cents: number, usd: string | null, decimals: number): string | null {
  const rate = usd ? Number(usd) : 0;
  if (!rate || !cents) return null;
  const amount = cents / 100 / rate;
  return amount.toLocaleString("en-US", { maximumFractionDigits: Math.min(decimals, amount < 1 ? 8 : 6) });
}

/**
 * Hero card on the home and use-case pages: choose a side, a price and a coin, see the live
 * crypto equivalent, and start the deal wizard pre-filled. No fees are shown (they're in the Terms).
 */
export function StartDealCard({ category, className }: { category?: string; className?: string }) {
  const router = useRouter();
  const assets = useQuery(api.assets.listEnabled);
  const [role, setRole] = useState<Role>("buying");
  const [amount, setAmount] = useState("2500");
  const [assetKey, setAssetKey] = useState<string | null>(null);

  const selected = (assetKey && assets?.some((a) => a.key === assetKey) ? assetKey : assets?.[0]?.key) ?? null;
  const asset = assets?.find((a) => a.key === selected);
  const cents = useMemo(() => {
    const n = Number(amount.replace(/[,\s$]/g, ""));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  }, [amount]);
  const outOfRange = asset && cents > 0 && (cents < asset.minUsdCents || cents > asset.maxUsdCents);
  const crypto = asset ? cryptoFor(cents, asset.usd, asset.decimals) : null;

  function start() {
    const q = new URLSearchParams({ role: role === "buying" ? "buyer" : "seller", price: String(cents / 100) });
    if (selected) q.set("asset", selected);
    if (category) q.set("category", category);
    router.push(`/app/transactions/new?${q.toString()}`);
  }

  const labelCls = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";
  const usd = (c: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(c / 100);

  return (
    <div className={cn("rounded-3xl border bg-white p-5 text-foreground shadow-xl shadow-navy-900/5 sm:p-7", className)}>
      <div className="space-y-5">
        <Segmented
          label="I'm"
          value={role}
          onChange={setRole}
          options={[
            { value: "buying", label: "I'm buying" },
            { value: "selling", label: "I'm selling" },
          ]}
        />

        <div>
          <label htmlFor="start-amount" className={labelCls}>
            Price in USD
          </label>
          <div className="mt-2 flex items-center rounded-xl border bg-surface px-4">
            <span className="font-heading text-2xl text-muted-foreground">$</span>
            <input
              id="start-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
              className="h-14 w-full bg-transparent pl-2 font-heading text-2xl font-semibold tabular-nums outline-none"
              aria-describedby="start-note"
            />
          </div>
        </div>

        <div>
          <p className={labelCls}>Pay with</p>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Crypto asset">
            {assets === undefined && <Loader2 className="size-4 animate-spin opacity-60" />}
            {assets?.length === 0 && <p className="text-sm text-muted-foreground">No assets are enabled yet.</p>}
            {assets?.map((a) => (
              <button
                key={a.key}
                type="button"
                role="radio"
                aria-checked={selected === a.key}
                onClick={() => setAssetKey(a.key)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition-colors",
                  selected === a.key ? "border-emerald-500 bg-emerald-500/15 font-semibold text-emerald-800" : "border-border text-muted-foreground hover:border-navy-300",
                )}
              >
                {a.symbol} <span className="opacity-70">· {networkShort(a.network)}</span>
              </button>
            ))}
          </div>
        </div>

        <div id="start-note" className="rounded-2xl bg-surface p-4 text-sm" aria-live="polite">
          {cents === 0 ? (
            <p className="text-muted-foreground">Enter a price to see it in crypto.</p>
          ) : outOfRange && asset ? (
            <p className="text-amber-700">
              With {asset.symbol}, deals are between {usd(asset.minUsdCents)} and {usd(asset.maxUsdCents)}.
            </p>
          ) : crypto && asset ? (
            <p className="flex items-center gap-1.5 text-navy-900">
              ≈ <span className="font-mono font-semibold">{crypto}</span> {asset.symbol} at today&apos;s rate
              <Tooltip>
                <TooltipTrigger aria-label="About this estimate">
                  <Info className="size-3.5 text-muted-foreground" />
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">The exact amount is quoted live on the payment page and held for 15 minutes.</TooltipContent>
              </Tooltip>
            </p>
          ) : (
            <p className="text-muted-foreground">Live price loading…</p>
          )}
        </div>

        <Button type="button" size="lg" onClick={start} disabled={!cents || !selected || !!outOfRange} className="h-12 w-full font-semibold">
          Start this transaction <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
