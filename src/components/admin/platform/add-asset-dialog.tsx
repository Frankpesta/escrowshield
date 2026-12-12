"use client";

import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { CheckCircle2, ChevronDown, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import { defaultTickers, NETWORK_PRESETS } from "../../../../convex/lib/networks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-bits";
import { errorMessage } from "@/lib/convex-error";
import { cn } from "@/lib/utils";

const CUSTOM = "custom";

type Form = {
  preset: string;
  symbol: string;
  name: string;
  network: string;
  key: string;
  decimals: string;
  addressRegex: string;
  txHashRegex: string;
  explorerTxUrl: string;
  explorerAddressUrl: string;
  memoRequired: boolean;
  coinbase: string;
  kraken: string;
  okx: string;
  min: string;
  max: string;
  reason: string;
};

const EMPTY: Form = {
  preset: "",
  symbol: "",
  name: "",
  network: "",
  key: "",
  decimals: "",
  addressRegex: "",
  txHashRegex: "",
  explorerTxUrl: "",
  explorerAddressUrl: "",
  memoRequired: false,
  coinbase: "",
  kraken: "",
  okx: "",
  min: "20",
  max: "100000",
  reason: "",
};

function Field({ id, label, hint, children }: { id: string; label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Admin "Add asset": pick a network preset (fills address/hash formats and explorer links),
 * enter the coin, check that the exchanges quote it, then save. New assets start disabled.
 */
export function AddAssetDialog() {
  const create = useMutation(api.adminPlatform.createAsset);
  const checkPrice = useAction(api.adminPlatform.checkPrice);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Form>(EMPTY);
  const [keyTouched, setKeyTouched] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [price, setPrice] = useState<{ usd: string; source: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const preset = NETWORK_PRESETS.find((p) => p.id === f.preset);
  const custom = f.preset === CUSTOM;

  /** Recompute the derived fields (key, decimals for native coins) from symbol + preset. */
  function derive(next: Form, touchedKey = keyTouched): Form {
    const p = NETWORK_PRESETS.find((x) => x.id === next.preset);
    const sym = next.symbol.toUpperCase();
    const out = { ...next, symbol: sym };
    if (!touchedKey) out.key = sym ? (p && p.nativeSymbol === sym ? sym : `${sym}${p?.keySuffix ?? ""}`) : "";
    if (p && p.nativeSymbol === sym && !next.decimals) out.decimals = String(p.nativeDecimals);
    return out;
  }

  function choosePreset(id: string) {
    setPrice(null);
    const p = NETWORK_PRESETS.find((x) => x.id === id);
    setAdvanced(id === CUSTOM);
    setF((cur) =>
      derive({
        ...cur,
        preset: id,
        network: p?.label ?? (id === CUSTOM ? cur.network : ""),
        addressRegex: p?.addressRegex ?? "",
        txHashRegex: p?.txHashRegex ?? "",
        explorerTxUrl: p?.explorerTxUrl ?? "",
        explorerAddressUrl: p?.explorerAddressUrl ?? "",
        memoRequired: p?.memoRequired ?? false,
      }),
    );
  }

  function setSymbol(symbol: string) {
    setPrice(null);
    setF((cur) => {
      const t = defaultTickers(symbol || "X");
      const tickersUntouched = !cur.coinbase || cur.coinbase === defaultTickers(cur.symbol || "X").coinbase;
      return derive({ ...cur, symbol, ...(tickersUntouched ? { coinbase: symbol ? t.coinbase : "", kraken: symbol ? t.kraken : "", okx: symbol ? t.okx : "" } : {}) });
    });
  }

  async function runCheck() {
    setChecking(true);
    setError(null);
    try {
      const r = await checkPrice({ symbol: f.symbol, tickers: { coinbase: f.coinbase || undefined, kraken: f.kraken || undefined, okx: f.okx || undefined } });
      if (r.ok) setPrice({ usd: r.usd, source: r.source });
      else {
        setPrice(null);
        setError(r.error);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setChecking(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.preset) return setError("Choose a network.");
    if (!price) return setError("Check the price first, so we know the exchanges can quote this coin.");
    setPending(true);
    setError(null);
    try {
      const key = await create({
        key: f.key,
        symbol: f.symbol,
        name: f.name,
        network: f.network,
        decimals: Number(f.decimals),
        addressRegex: f.addressRegex,
        txHashRegex: f.txHashRegex,
        explorerTxUrl: f.explorerTxUrl,
        explorerAddressUrl: f.explorerAddressUrl,
        memoRequired: f.memoRequired,
        tickers: { coinbase: f.coinbase || undefined, kraken: f.kraken || undefined, okx: f.okx || undefined },
        minUsdCents: Math.round(Number(f.min.replace(/[,$\s]/g, "")) * 100),
        maxUsdCents: Math.round(Number(f.max.replace(/[,$\s]/g, "")) * 100),
        reason: f.reason,
      });
      toast.success(`${key} added. Set its receiving address, then enable it.`);
      setOpen(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((cur) => ({ ...cur, [k]: e.target.value }));

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setF(EMPTY);
          setKeyTouched(false);
          setAdvanced(false);
          setPrice(null);
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button className="bg-emerald-600 text-white hover:bg-emerald-700">
          <Plus className="size-4" /> Add asset
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>Add a crypto asset</DialogTitle>
            <DialogDescription>
              One asset = one coin on one network (USDT on Tron and USDT on BSC are two assets). It starts disabled: set its receiving address, then enable it.
            </DialogDescription>
          </DialogHeader>

          <Field id="aa-network" label="Network">
            <select id="aa-network" value={f.preset} onChange={(e) => choosePreset(e.target.value)} className="h-10 w-full rounded-md border bg-white px-3 text-sm">
              <option value="">Choose a network…</option>
              {NETWORK_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              <option value={CUSTOM}>Other network (enter details)</option>
            </select>
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="aa-symbol" label="Symbol" hint={preset ? `e.g. ${preset.nativeSymbol} or USDT` : undefined}>
              <Input id="aa-symbol" value={f.symbol} maxLength={10} onChange={(e) => setSymbol(e.target.value.replace(/[^A-Za-z0-9]/g, ""))} className="h-10 font-mono uppercase" />
            </Field>
            <Field id="aa-name" label="Name">
              <Input id="aa-name" value={f.name} maxLength={40} onChange={set("name")} placeholder="e.g. Tether" className="h-10" />
            </Field>
            <Field id="aa-decimals" label="Decimals" hint="Check the token contract on the explorer.">
              <Input id="aa-decimals" value={f.decimals} inputMode="numeric" onChange={(e) => setF((c) => ({ ...c, decimals: e.target.value.replace(/\D/g, "") }))} className="h-10" />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="aa-netname" label="Network name shown to users">
              <Input id="aa-netname" value={f.network} maxLength={40} onChange={set("network")} className="h-10" />
            </Field>
            <Field id="aa-key" label="Asset key" hint="Internal ID, can't be changed later.">
              <Input
                id="aa-key"
                value={f.key}
                onChange={(e) => {
                  setKeyTouched(true);
                  setF((c) => ({ ...c, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "") }));
                }}
                className="h-10 font-mono"
              />
            </Field>
          </div>

          <div className="rounded-lg border p-4">
            <p className="text-sm font-medium text-navy-900">Price feed</p>
            <p className="text-xs text-muted-foreground">Prices come from Coinbase, with Kraken then OKX as backup. Clear a ticker the exchange doesn&apos;t list. Tickers are filled in from the symbol; change them if the exchange uses another name.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
              <Field id="aa-cb" label="Coinbase ticker">
                <Input id="aa-cb" value={f.coinbase} onChange={(e) => { setPrice(null); set("coinbase")(e); }} placeholder="SOL-USD" className="h-10 font-mono" />
              </Field>
              <Field id="aa-kr" label="Kraken ticker">
                <Input id="aa-kr" value={f.kraken} onChange={(e) => { setPrice(null); set("kraken")(e); }} placeholder="SOLUSD" className="h-10 font-mono" />
              </Field>
              <Field id="aa-okx" label="OKX ticker">
                <Input id="aa-okx" value={f.okx} onChange={(e) => { setPrice(null); set("okx")(e); }} placeholder="SOL-USDT" className="h-10 font-mono" />
              </Field>
              <Button type="button" variant="outline" className="h-10" disabled={checking || !f.symbol || (!f.coinbase && !f.kraken && !f.okx)} onClick={() => void runCheck()}>
                {checking && <Loader2 className="size-4 animate-spin" />} Check price
              </Button>
            </div>
            {price && (
              <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-800">
                <CheckCircle2 className="size-4" /> 1 {f.symbol} = ${Number(price.usd).toLocaleString("en-US", { maximumFractionDigits: 8 })} (from {price.source})
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="aa-min" label="Minimum deal (USD)">
              <Input id="aa-min" value={f.min} inputMode="decimal" onChange={set("min")} className="h-10" />
            </Field>
            <Field id="aa-max" label="Maximum deal (USD)">
              <Input id="aa-max" value={f.max} inputMode="decimal" onChange={set("max")} className="h-10" />
            </Field>
          </div>

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={f.memoRequired} onChange={(e) => setF((c) => ({ ...c, memoRequired: e.target.checked }))} className="mt-0.5 size-4 accent-emerald-600" />
            <span>
              Payments need a memo / destination tag
              <span className="block text-xs text-muted-foreground">For networks like XRP and TON, where one exchange address serves many customers.</span>
            </span>
          </label>

          {f.preset && (
            <div className="rounded-lg border">
              <button type="button" onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-navy-900">
                Address and explorer details {custom ? "" : "(filled in from the network)"}
                <ChevronDown className={cn("size-4 transition-transform", advanced && "rotate-180")} />
              </button>
              {advanced && (
                <div className="space-y-4 border-t p-4">
                  <Field id="aa-addr" label="Address format (regular expression)">
                    <Input id="aa-addr" value={f.addressRegex} onChange={set("addressRegex")} placeholder="^0x[a-fA-F0-9]{40}$" className="h-10 font-mono text-xs" />
                  </Field>
                  <Field id="aa-hash" label="Transaction hash format (regular expression)">
                    <Input id="aa-hash" value={f.txHashRegex} onChange={set("txHashRegex")} placeholder="^0x[a-fA-F0-9]{64}$" className="h-10 font-mono text-xs" />
                  </Field>
                  <Field id="aa-txurl" label="Explorer transaction link" hint="Must contain {hash}.">
                    <Input id="aa-txurl" value={f.explorerTxUrl} onChange={set("explorerTxUrl")} placeholder="https://explorer.example/tx/{hash}" className="h-10 font-mono text-xs" />
                  </Field>
                  <Field id="aa-addrurl" label="Explorer address link" hint="Must contain {address}.">
                    <Input id="aa-addrurl" value={f.explorerAddressUrl} onChange={set("explorerAddressUrl")} placeholder="https://explorer.example/address/{address}" className="h-10 font-mono text-xs" />
                  </Field>
                </div>
              )}
            </div>
          )}

          <Field id="aa-reason" label="Reason (audit log)">
            <Textarea id="aa-reason" rows={2} value={f.reason} onChange={set("reason")} />
          </Field>

          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending} className="bg-emerald-600 text-white hover:bg-emerald-700">
              {pending && <Loader2 className="size-4 animate-spin" />} Add asset
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
