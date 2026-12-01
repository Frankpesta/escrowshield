"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { networkShort } from "@/lib/format";
import { useQuery } from "convex/react";
import { ArrowRight, Info, Loader2 } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CountUp } from "./motion";

type Role = "buying" | "selling";
type Payer = "buyer" | "seller" | "split";

const usd = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  dark,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
  dark?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid gap-1 rounded-xl p-1", dark ? "bg-navy-950/60" : "bg-muted")} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
            value === o.value
              ? dark
                ? "bg-emerald-500 text-navy-950"
                : "bg-white text-navy-900 shadow-sm"
              : dark
                ? "text-navy-100 hover:text-white"
                : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export type CalculatorPreset = { category?: string; role?: Role; amount?: number };

/**
 * Fee calculator (§4 shared component): role, USD amount, enabled-asset chips, fee payer.
 * Output: fee, buyer pays, seller receives, and a live ≈ crypto estimate.
 */
export function FeeCalculator({
  tone = "light",
  preset,
  className,
}: {
  tone?: "light" | "dark";
  preset?: CalculatorPreset;
  className?: string;
}) {
  const dark = tone === "dark";
  const router = useRouter();
  const assets = useQuery(api.assets.listEnabled);
  const [role, setRole] = useState<Role>(preset?.role ?? "buying");
  const [amount, setAmount] = useState(String(preset?.amount ?? 2500));
  const [assetKey, setAssetKey] = useState<string | null>(null);
  const [payer, setPayer] = useState<Payer>("split");

  // Default to the first enabled asset; fall back if the chosen one is disabled.
  const selected = (assetKey && assets?.some((a) => a.key === assetKey) ? assetKey : assets?.[0]?.key) ?? null;
  const cents = useMemo(() => {
    const n = Number(amount.replace(/[,\s$]/g, ""));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  }, [amount]);
  const deferredCents = useDeferredValue(cents);
  const quote = useQuery(
    api.fees.quote,
    deferredCents > 0 ? { priceUsdCents: deferredCents, assetKey: selected ?? undefined, feePayer: payer } : "skip",
  );
  const asset = assets?.find((a) => a.key === selected);
  const ok = quote?.ok ? quote : null;

  function start() {
    const draft = { role, priceUsd: cents / 100, assetKey: selected, feePayer: payer, category: preset?.category };
    try {
      sessionStorage.setItem("es:draft", JSON.stringify(draft));
    } catch {
      /* storage unavailable: the wizard simply starts empty */
    }
    router.push("/app/transactions/new");
  }

  const labelCls = cn("text-xs font-semibold tracking-wide uppercase", dark ? "text-navy-200" : "text-muted-foreground");

  return (
    <div
      className={cn(
        "rounded-3xl p-5 sm:p-7",
        dark ? "border border-white/10 bg-navy-900/70 text-white shadow-2xl shadow-navy-950/40 backdrop-blur" : "border bg-white text-foreground shadow-xl shadow-navy-900/5",
        className,
      )}
    >
      <div className="space-y-5">
        <Segmented
          label="I'm"
          dark={dark}
          value={role}
          onChange={setRole}
          options={[
            { value: "buying", label: "I'm buying" },
            { value: "selling", label: "I'm selling" },
          ]}
        />

        <div>
          <label htmlFor="calc-amount" className={labelCls}>
            Price in USD
          </label>
          <div className={cn("mt-2 flex items-center rounded-xl border px-4", dark ? "border-white/15 bg-navy-950/50" : "bg-surface")}>
            <span className={cn("font-heading text-2xl", dark ? "text-navy-300" : "text-muted-foreground")}>$</span>
            <input
              id="calc-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
              className="h-14 w-full bg-transparent pl-2 font-heading text-2xl font-semibold tabular-nums outline-none"
              aria-describedby="calc-error"
            />
          </div>
        </div>

        <div>
          <p className={labelCls}>Pay with</p>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Crypto asset">
            {assets === undefined && <Loader2 className="size-4 animate-spin opacity-60" />}
            {assets?.length === 0 && <p className="text-sm opacity-80">No assets are enabled yet.</p>}
            {assets?.map((a) => (
              <button
                key={a.key}
                type="button"
                role="radio"
                aria-checked={selected === a.key}
                onClick={() => setAssetKey(a.key)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition-colors",
                  selected === a.key
                    ? "border-emerald-500 bg-emerald-500/15 font-semibold " + (dark ? "text-emerald-200" : "text-emerald-800")
                    : dark
                      ? "border-white/15 text-navy-100 hover:border-white/40"
                      : "border-border text-muted-foreground hover:border-navy-300",
                )}
              >
                {a.symbol} <span className="opacity-70">· {networkShort(a.network)}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className={labelCls}>Who pays the fee</p>
          <div className="mt-2">
            <Segmented
              label="Who pays the fee"
              dark={dark}
              value={payer}
              onChange={setPayer}
              options={[
                { value: "buyer", label: "Buyer" },
                { value: "split", label: "50 / 50" },
                { value: "seller", label: "Seller" },
              ]}
            />
          </div>
        </div>

        <div className={cn("rounded-2xl p-4", dark ? "bg-navy-950/60" : "bg-surface")} aria-live="polite">
          {quote && !quote.ok ? (
            <p id="calc-error" className={cn("text-sm", dark ? "text-amber-300" : "text-amber-700")}>
              {quote.error}
            </p>
          ) : cents === 0 ? (
            <p id="calc-error" className="text-sm opacity-80">Enter a price to see your fee.</p>
          ) : (
            <dl className="space-y-2 text-sm">
              <Row label={`EscrowShield fee${ok ? ` (${(ok.pctBps / 100).toFixed(2).replace(/\.?0+$/, "")}%)` : ""}`} dark={dark}>
                {ok ? <CountUp value={ok.feeUsdCents} format={usd} /> : "—"}
              </Row>
              <Row label="Buyer pays" dark={dark} strong={role === "buying"}>
                {ok ? <CountUp value={ok.buyerPaysUsdCents} format={usd} /> : "—"}
              </Row>
              <Row label="Seller receives" dark={dark} strong={role === "selling"}>
                {ok ? <CountUp value={ok.sellerReceivesUsdCents} format={usd} /> : "—"}
              </Row>
              {ok?.estimate && asset && (
                <div className={cn("mt-3 border-t pt-3 text-xs", dark ? "border-white/10 text-navy-200" : "text-muted-foreground")}>
                  <p className="flex items-center gap-1">
                    ≈ <span className="font-mono">{role === "buying" ? ok.estimate.buyerPays : ok.estimate.sellerReceives}</span>{" "}
                    {asset.symbol} {role === "buying" ? "to pay" : "to receive"} at today&apos;s rate
                    <Tooltip>
                      <TooltipTrigger aria-label="About the estimate">
                        <Info className="size-3.5" />
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs">
                        The exact crypto amount is quoted live on the payment page and held for 15 minutes. Payout network
                        fees are deducted from the amount sent.
                      </TooltipContent>
                    </Tooltip>
                  </p>
                </div>
              )}
            </dl>
          )}
        </div>

        <Button
          type="button"
          size="lg"
          onClick={start}
          disabled={!ok}
          className={cn("h-12 w-full font-semibold", dark && "bg-emerald-500 text-navy-950 hover:bg-emerald-400")}
        >
          Start this transaction <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}

function Row({ label, children, dark, strong }: { label: string; children: React.ReactNode; dark?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={dark ? "text-navy-200" : "text-muted-foreground"}>{label}</dt>
      <dd className={cn("font-heading tabular-nums", strong ? "text-lg font-bold" : "font-semibold")}>{children}</dd>
    </div>
  );
}
