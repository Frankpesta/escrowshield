"use client";

import Link from "next/link";
import { SavedWalletPicker } from "@/components/app/wallets/saved-wallet-picker";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeftRight, Check, CheckCircle2, Globe, Loader2, Package, ShoppingCart, Store, Briefcase } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { CATEGORY_LABELS, TX_LIMITS, validateTermsInput, type Category } from "../../../../convex/lib/txRules";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/auth/form-bits";
import { errorMessage } from "@/lib/convex-error";
import { formatUsdCents, networkShort } from "@/lib/format";
import { FEE_PAYER_LABEL } from "@/lib/tx-format";
import { cn } from "@/lib/utils";
import { CopyButton } from "./bits";

type Role = "buyer" | "seller";
type FeePayer = "buyer" | "seller" | "split";
type Form = {
  role: Role;
  title: string;
  category: Category;
  description: string;
  price: string; // USD as typed
  assetKey: string;
  feePayer: FeePayer;
  deliveryWindowDays: number;
  swapSymbol: string;
  swapNetwork: string;
  swapAmount: string;
  counterparty: string;
  message: string;
  myAddress: string;
  myMemo: string;
  swapReceivingAddress: string;
};

const EMPTY: Form = {
  role: "seller",
  title: "",
  category: "digital_goods",
  description: "",
  price: "",
  assetKey: "",
  feePayer: "buyer",
  deliveryWindowDays: 7,
  swapSymbol: "",
  swapNetwork: "",
  swapAmount: "",
  counterparty: "",
  message: "",
  myAddress: "",
  myMemo: "",
  swapReceivingAddress: "",
};

const STEPS = ["Your role", "The item", "Price & payment", "Delivery & wallet", "Invite & review"] as const;
const CATEGORY_ICONS: Record<Category, typeof Globe> = { domains: Globe, digital_goods: Package, online_business: Briefcase, crypto_swap: ArrowLeftRight };

function toCents(price: string): number {
  const n = Number(price.replace(/[,$\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

export function NewTransactionWizard() {
  const params = useSearchParams();
  const draftParam = params.get("draft") as Id<"transactions"> | null;
  const existing = useAuthedQuery(api.transactions.get, draftParam ? { id: draftParam } : "skip");
  if (draftParam && existing === undefined) return <Skeleton className="h-[560px] w-full rounded-2xl" />;
  if (draftParam && (!existing || existing.status !== "draft")) {
    return <p className="text-muted-foreground">This draft no longer exists. <Link className="text-emerald-700 underline" href="/app/transactions/new">Start a new transaction</Link>.</p>;
  }
  const initial: Form = existing
    ? {
        ...EMPTY,
        role: existing.role,
        title: existing.terms.title,
        category: existing.terms.category,
        description: existing.terms.description,
        price: existing.terms.priceUsdCents ? String(existing.terms.priceUsdCents / 100) : "",
        assetKey: existing.terms.assetKey,
        feePayer: existing.terms.feePayer,
        deliveryWindowDays: existing.terms.deliveryWindowDays,
        swapSymbol: existing.terms.swapDetails?.assetSymbol ?? "",
        swapNetwork: existing.terms.swapDetails?.network ?? "",
        swapAmount: existing.terms.swapDetails?.amount ?? "",
        counterparty: existing.draft?.counterparty ?? "",
        message: existing.draft?.message ?? "",
        myAddress: existing.myAddress ?? "",
        myMemo: existing.myMemo ?? "",
        swapReceivingAddress: existing.swapReceivingAddress ?? "",
      }
    : { ...EMPTY, role: params.get("role") === "buyer" ? "buyer" : "seller" };
  return <Wizard key={draftParam ?? "new"} initial={initial} draftId={draftParam} />;
}

function Wizard({ initial, draftId: initialDraftId }: { initial: Form; draftId: Id<"transactions"> | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(initial);
  const [step, setStep] = useState(initialDraftId ? 1 : 0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ inviteUrl: string; ref: string; id: Id<"transactions"> } | null>(null);
  const [agree, setAgree] = useState(false);
  const draftId = useRef<Id<"transactions"> | null>(initialDraftId);
  const saveDraft = useMutation(api.transactions.saveDraft);
  const send = useMutation(api.transactions.send);
  const assets = useQuery(api.assets.listEnabled);
  const asset = assets?.find((a) => a.key === form.assetKey);
  const cents = toCents(form.price);
  const fee = useQuery(api.fees.quote, cents > 0 ? { priceUsdCents: cents, assetKey: form.assetKey || undefined, feePayer: form.feePayer } : "skip");

  const set = <K extends keyof Form>(k: K, val: Form[K]) => setForm((f) => ({ ...f, [k]: val }));

  function payload() {
    const swap = form.category === "crypto_swap" ? { assetSymbol: form.swapSymbol, network: form.swapNetwork, amount: form.swapAmount } : undefined;
    return {
      id: draftId.current ?? undefined,
      role: form.role,
      title: form.title,
      category: form.category,
      description: form.description,
      priceUsdCents: cents || undefined,
      assetKey: form.assetKey || undefined,
      feePayer: form.feePayer,
      deliveryWindowDays: form.deliveryWindowDays,
      swapDetails: swap,
      counterparty: form.counterparty,
      message: form.message,
      myAddress: form.myAddress || undefined,
      myMemo: form.myMemo || undefined,
      swapReceivingAddress: form.swapReceivingAddress || undefined,
    };
  }

  async function save() {
    setSaving("saving");
    const id = await saveDraft(payload());
    if (!draftId.current) {
      draftId.current = id;
      router.replace(`/app/transactions/new?draft=${id}`, { scroll: false });
    }
    setSaving("saved");
    return id;
  }

  // Autosave: debounce edits once the user is past the first step and has typed a title.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (sent || step === 0 || !form.title.trim()) return;
    const id = setTimeout(() => save().catch(() => setSaving("idle")), 900);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save reads the latest form
  }, [form]);

  function validateStep(s: number): string | null {
    if (s === 1) {
      const err = validateTermsInput({
        title: form.title,
        description: form.description,
        deliveryWindowDays: form.deliveryWindowDays,
        category: form.category,
        swapDetails: form.category === "crypto_swap" ? { assetSymbol: form.swapSymbol, network: form.swapNetwork, amount: form.swapAmount } : undefined,
      });
      return err;
    }
    if (s === 2) {
      if (!cents) return "Enter the price in USD.";
      if (!form.assetKey) return "Choose the crypto the buyer pays with.";
      if (asset && (cents < asset.minUsdCents || cents > asset.maxUsdCents)) {
        return `With ${asset.symbol} the price must be between ${formatUsdCents(asset.minUsdCents, { whole: true })} and ${formatUsdCents(asset.maxUsdCents, { whole: true })}.`;
      }
    }
    if (s === 3) {
      if (form.deliveryWindowDays < 1 || form.deliveryWindowDays > 60) return "The delivery window must be 1–60 days.";
      if (!form.myAddress.trim()) return form.role === "seller" ? "Enter the wallet you'll be paid to." : "Enter your refund wallet.";
      if (asset && !new RegExp(asset.addressRegex).test(form.myAddress.trim())) {
        return `That isn't a valid ${asset.symbol} address on ${asset.network}.`;
      }
      if (form.role === "buyer" && form.category === "crypto_swap" && form.swapReceivingAddress.trim().length < 10) {
        return `Enter the wallet where you'll receive the ${form.swapSymbol || "coin"}.`;
      }
    }
    if (s === 4 && !agree) return "Please confirm the terms to send the invite.";
    return null;
  }

  async function next() {
    const err = validateStep(step);
    setError(err);
    if (err) return;
    if (step === 0) {
      setStep(1);
      return;
    }
    try {
      await save();
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function onSend() {
    const err = validateStep(4);
    setError(err);
    if (err) return;
    setSending(true);
    try {
      const id = await save();
      const r = await send({ id });
      setSent({ ...r, id });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  if (sent) return <SentScreen sent={sent} counterparty={form.counterparty} />;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="rounded-2xl border bg-white p-6 lg:p-8">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-navy-900">New transaction</h1>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {saving === "saving" ? "Saving…" : saving === "saved" ? "Draft saved" : ""}
          </span>
        </div>
        <ol className="mt-6 flex gap-2" aria-label="Progress">
          {STEPS.map((label, i) => (
            <li key={label} className="flex-1" aria-current={i === step ? "step" : undefined}>
              <button
                type="button"
                disabled={i > step}
                onClick={() => setStep(i)}
                className={cn("h-1.5 w-full rounded-full", i < step ? "bg-emerald-500" : i === step ? "bg-navy-900" : "bg-muted")}
                aria-label={`Step ${i + 1}: ${label}`}
              />
              <span className={cn("mt-2 hidden text-xs md:block", i === step ? "font-medium text-navy-900" : "text-muted-foreground")}>{label}</span>
            </li>
          ))}
        </ol>

        <div className="mt-8 space-y-6">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["seller", Store, "I'm selling", "You deliver the item and get paid once the buyer accepts."],
                  ["buyer", ShoppingCart, "I'm buying", "You pay EscrowShield; the seller is paid only after you accept."],
                ] as const
              ).map(([r, Icon, title, body]) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => set("role", r)}
                  aria-pressed={form.role === r}
                  className={cn(
                    "rounded-xl border p-5 text-left transition-colors",
                    form.role === r ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600" : "hover:bg-muted/40",
                  )}
                >
                  <Icon className="size-6 text-emerald-700" />
                  <p className="mt-3 font-semibold text-navy-900">{title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{body}</p>
                </button>
              ))}
            </div>
          )}

          {step === 1 && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="title">Title</Label>
                <Input id="title" className="h-11" maxLength={TX_LIMITS.title.max} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. example.com domain name" />
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Category</legend>
                <p className="text-xs text-muted-foreground">EscrowShield is for digital products only. No physical goods or shipping.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => {
                    const Icon = CATEGORY_ICONS[c];
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => set("category", c)}
                        aria-pressed={form.category === c}
                        className={cn("flex items-center gap-3 rounded-lg border p-3 text-left text-sm", form.category === c ? "border-emerald-600 bg-emerald-50 font-medium" : "hover:bg-muted/40")}
                      >
                        <Icon className="size-4 text-emerald-700" />
                        {CATEGORY_LABELS[c]}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div className="space-y-1.5">
                <Label htmlFor="desc">Description</Label>
                <Textarea
                  id="desc"
                  rows={6}
                  maxLength={TX_LIMITS.description.max}
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  placeholder="What exactly is included, how it will be handed over, and anything the buyer should check."
                />
                <p className="text-right text-xs text-muted-foreground">{form.description.length}/{TX_LIMITS.description.max}</p>
              </div>
              {form.category === "crypto_swap" && (
                <div className="rounded-xl border bg-surface p-4">
                  <p className="text-sm font-medium text-navy-900">What the seller sends</p>
                  <p className="text-xs text-muted-foreground">The seller sends this directly to the buyer. The buyer&apos;s payment stays in escrow until it arrives.</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <TextField id="swapAmount" label="Amount" value={form.swapAmount} onChange={(v) => set("swapAmount", v)} placeholder="0.5" inputMode="decimal" />
                    <TextField id="swapSymbol" label="Coin" value={form.swapSymbol} onChange={(v) => set("swapSymbol", v.toUpperCase())} placeholder="BTC" />
                    <TextField id="swapNetwork" label="Network" value={form.swapNetwork} onChange={(v) => set("swapNetwork", v)} placeholder="Bitcoin" />
                  </div>
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="price">Price (USD)</Label>
                <div className="relative max-w-xs">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">$</span>
                  <Input id="price" className="h-11 pl-7 font-mono" inputMode="decimal" value={form.price} onChange={(e) => set("price", e.target.value)} placeholder="1,500" />
                </div>
                <p className="text-xs text-muted-foreground">Deals are priced in USD. The crypto amount is quoted live when the buyer pays.</p>
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Buyer pays with</legend>
                {assets === undefined ? (
                  <Skeleton className="h-10 w-full" />
                ) : assets.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No crypto is enabled right now.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {assets.map((a) => (
                      <button
                        key={a.key}
                        type="button"
                        onClick={() => set("assetKey", a.key)}
                        aria-pressed={form.assetKey === a.key}
                        className={cn("rounded-full border px-3 py-1.5 text-sm", form.assetKey === a.key ? "border-emerald-600 bg-emerald-50 font-medium text-emerald-900" : "hover:bg-muted/40")}
                      >
                        {a.symbol} <span className="text-muted-foreground">· {networkShort(a.network)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Who pays the escrow fee?</legend>
                <div className="inline-flex rounded-lg border p-1">
                  {(Object.keys(FEE_PAYER_LABEL) as FeePayer[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => set("feePayer", p)}
                      aria-pressed={form.feePayer === p}
                      className={cn("rounded-md px-3 py-1.5 text-sm", form.feePayer === p ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900")}
                    >
                      {FEE_PAYER_LABEL[p]}
                    </button>
                  ))}
                </div>
              </fieldset>
              {fee && !fee.ok && <p className="text-sm text-destructive">{fee.error}</p>}
            </>
          )}

          {step === 3 && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="days">Seller delivers within</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="days"
                    type="number"
                    min={1}
                    max={60}
                    className="h-11 w-24"
                    value={form.deliveryWindowDays}
                    onChange={(e) => set("deliveryWindowDays", Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  />
                  <span className="text-sm text-muted-foreground">days after the payment is confirmed</span>
                </div>
              </div>
              <div className="rounded-xl border bg-surface p-4">
                <p className="text-sm font-medium text-navy-900">{form.role === "seller" ? "Where should we pay you?" : "Where should refunds go?"}</p>
                <p className="text-xs text-muted-foreground">
                  {form.role === "seller"
                    ? `Your ${asset?.symbol ?? "crypto"} wallet on ${asset?.network ?? "the chosen network"}. It locks into the deal once both sides agree.`
                    : `Your own ${asset?.symbol ?? "crypto"} wallet on ${asset?.network ?? "the chosen network"}, used only if the deal is refunded. Not an exchange deposit address.`}
                </p>
                <div className="mt-3">
                  <SavedWalletPicker
                    assetKey={form.assetKey || undefined}
                    value={form.myAddress}
                    onPick={(addr, memo) => setForm((f) => ({ ...f, myAddress: addr, myMemo: memo }))}
                  />
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
                  <TextField id="myAddress" label="Wallet address" value={form.myAddress} onChange={(v) => set("myAddress", v.trim())} mono />
                  <TextField id="myMemo" label={asset?.memoRequired ? "Memo / tag" : "Memo / tag (optional)"} value={form.myMemo} onChange={(v) => set("myMemo", v)} mono />
                </div>
              </div>
              {form.role === "buyer" && form.category === "crypto_swap" && (
                <div className="rounded-xl border bg-surface p-4">
                  <TextField
                    id="swapRecv"
                    label={`Your ${form.swapSymbol || "coin"} wallet on ${form.swapNetwork || "its network"} (the seller sends here)`}
                    value={form.swapReceivingAddress}
                    onChange={(v) => set("swapReceivingAddress", v.trim())}
                    mono
                  />
                </div>
              )}
            </>
          )}

          {step === 4 && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="cp">The {form.role === "seller" ? "buyer" : "seller"}</Label>
                <Input id="cp" className="h-11" value={form.counterparty} onChange={(e) => set("counterparty", e.target.value)} placeholder="Email address or @username" />
                <p className="text-xs text-muted-foreground">Leave empty to get a private link you can send them yourself. Only verified users can join.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="msg">Message (optional)</Label>
                <Textarea id="msg" rows={3} maxLength={TX_LIMITS.message.max} value={form.message} onChange={(e) => set("message", e.target.value)} />
              </div>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1 size-4 accent-emerald-600" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>
                  I agree to the{" "}
                  <Link href="/legal/escrow-instructions" target="_blank" className="font-medium text-emerald-700 hover:underline">
                    escrow instructions
                  </Link>{" "}
                  and confirm this deal is for a lawful digital product.
                </span>
              </label>
            </>
          )}
        </div>

        <FormError message={error} />
        <div className="mt-8 flex items-center justify-between gap-3">
          <Button variant="outline" size="lg" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            Back
          </Button>
          {step < 4 ? (
            <Button size="lg" onClick={next}>
              Continue
            </Button>
          ) : (
            <Button size="lg" onClick={onSend} disabled={sending}>
              {sending && <Loader2 className="size-4 animate-spin" />} Send invite
            </Button>
          )}
        </div>
      </section>

      <SummaryPanel form={form} cents={cents} asset={asset} fee={fee && fee.ok ? fee : null} />
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  mono,
  inputMode,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
  inputMode?: "decimal";
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className={cn("h-11", mono && "font-mono text-sm")} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode={inputMode} spellCheck={false} autoComplete="off" />
    </div>
  );
}

type FeeOk = { feeUsdCents: number; pctBps: number; buyerPaysUsdCents: number; sellerReceivesUsdCents: number; estimate: null | { buyerPays: string; sellerReceives: string } };

function SummaryPanel({ form, cents, asset, fee }: { form: Form; cents: number; asset?: { symbol: string; network: string }; fee: FeeOk | null }) {
  const rows = useMemo(
    () => [
      ["You are", form.role === "seller" ? "Selling" : "Buying"],
      ["Item", form.title || "—"],
      ["Category", CATEGORY_LABELS[form.category]],
      ["Price", cents ? formatUsdCents(cents) : "—"],
      ["Paid in", asset ? `${asset.symbol} · ${networkShort(asset.network)}` : "—"],
      ["Escrow fee", fee ? `${formatUsdCents(fee.feeUsdCents)} · ${FEE_PAYER_LABEL[form.feePayer]}` : "—"],
      ["Delivery", `${form.deliveryWindowDays} days`],
    ],
    [form, cents, asset, fee],
  );
  return (
    <aside className="h-fit rounded-2xl border bg-white p-6 xl:sticky xl:top-22">
      <h2 className="font-semibold text-navy-900">Summary</h2>
      <dl className="mt-4 space-y-2.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="truncate text-right font-medium text-navy-900">{v}</dd>
          </div>
        ))}
      </dl>
      {fee && (
        <div className="mt-5 space-y-2 rounded-xl bg-surface p-4 text-sm">
          <div className="flex justify-between">
            <span>Buyer pays</span>
            <span className="font-semibold">{formatUsdCents(fee.buyerPaysUsdCents)}</span>
          </div>
          {fee.estimate && asset && (
            <p className="text-right font-mono text-xs text-muted-foreground">
              ≈ {fee.estimate.buyerPays} {asset.symbol}
            </p>
          )}
          <div className="flex justify-between">
            <span>Seller receives</span>
            <span className="font-semibold">{formatUsdCents(fee.sellerReceivesUsdCents)}</span>
          </div>
          <p className="pt-1 text-xs text-muted-foreground">≈ estimates only. The crypto amount is fixed by a 15-minute quote when the buyer pays.</p>
        </div>
      )}
    </aside>
  );
}

function SentScreen({ sent, counterparty }: { sent: { inviteUrl: string; ref: string; id: Id<"transactions"> }; counterparty: string }) {
  return (
    <section className="mx-auto max-w-xl rounded-2xl border bg-white p-8 text-center">
      <CheckCircle2 className="mx-auto size-12 text-emerald-600" />
      <h1 className="mt-4 text-2xl font-bold text-navy-900">Invite sent</h1>
      <p className="mt-2 text-muted-foreground">
        {counterparty.trim()
          ? `We've invited ${counterparty.trim()} to ${sent.ref}. You'll be notified when they respond.`
          : `Deal ${sent.ref} is ready. Send this private link to the other party:`}
      </p>
      <div className="mt-5 flex items-center gap-2 rounded-lg border bg-surface p-2 text-left">
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{sent.inviteUrl}</span>
        <CopyButton value={sent.inviteUrl} label="Copy invite link" />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">The link works once and expires in 7 days. We only show it now.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Button asChild variant="outline">
          <Link href="/app/transactions">All transactions</Link>
        </Button>
        <Button asChild>
          <Link href={`/app/transactions/${sent.id}`}>
            <Check className="size-4" /> View deal
          </Link>
        </Button>
      </div>
    </section>
  );
}
