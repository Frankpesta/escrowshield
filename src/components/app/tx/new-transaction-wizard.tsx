"use client";

import Link from "next/link";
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
import { cn } from "@/lib/utils";
import { CopyButton } from "./bits";

type Role = "buyer" | "seller";
type Form = {
  role: Role;
  title: string;
  category: Category;
  description: string;
  price: string; // USD as typed
  assetKey: string;
  deliveryWindowDays: number;
  swapAssetKey: string;
  swapSymbol: string;
  swapNetwork: string;
  swapAmount: string;
  counterparty: string;
  message: string;
  swapReceivingAddress: string;
};

const EMPTY: Form = {
  role: "seller",
  title: "",
  category: "digital_goods",
  description: "",
  price: "",
  assetKey: "",
  deliveryWindowDays: 7,
  swapAssetKey: "",
  swapSymbol: "",
  swapNetwork: "",
  swapAmount: "",
  counterparty: "",
  message: "",
  swapReceivingAddress: "",
};

const STEPS = ["Your role", "The item", "Price & payment", "Delivery", "Invite & review"] as const;
const CATEGORY_ICONS: Record<Category, typeof Globe> = { domains: Globe, digital_goods: Package, online_business: Briefcase, crypto_swap: ArrowLeftRight };

/** New deal pre-filled from the "start a deal" card (?role=&price=&asset=&category=). */
function fromParams(params: URLSearchParams): Form {
  const cat = params.get("category");
  const price = Number(params.get("price"));
  return {
    ...EMPTY,
    role: params.get("role") === "buyer" ? "buyer" : "seller",
    category: cat && cat in CATEGORY_ICONS ? (cat as Category) : EMPTY.category,
    price: Number.isFinite(price) && price > 0 ? String(price) : "",
    assetKey: params.get("asset")?.slice(0, 30) ?? "",
  };
}

function toCents(price: string): number {
  const n = Number(price.replace(/[,$\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

export function NewTransactionWizard() {
  const params = useSearchParams();
  const draftParam = params.get("draft") as Id<"transactions"> | null;
  const existing = useAuthedQuery(api.transactions.get, draftParam ? { id: draftParam } : "skip");
  // Once this page has shown a real draft, keep the wizard mounted: sending it changes its status,
  // and the wizard then shows its own "invite sent" screen.
  const [openedDraft, setOpenedDraft] = useState<string | null>(null);
  if (draftParam && existing?.status === "draft" && openedDraft !== draftParam) setOpenedDraft(draftParam);
  if (draftParam && existing === undefined) return <Skeleton className="h-[560px] w-full rounded-2xl" />;
  if (draftParam && openedDraft !== draftParam && (!existing || existing.status !== "draft")) {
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
        deliveryWindowDays: existing.terms.deliveryWindowDays,
        swapAssetKey: existing.terms.swapDetails?.assetKey ?? "",
        swapSymbol: existing.terms.swapDetails?.assetSymbol ?? "",
        swapNetwork: existing.terms.swapDetails?.network ?? "",
        swapAmount: existing.terms.swapDetails?.amount ?? "",
        counterparty: existing.draft?.counterparty ?? "",
        message: existing.draft?.message ?? "",
        swapReceivingAddress: existing.swapReceivingAddress ?? "",
      }
    : fromParams(params);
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
  // The asset's deal-size range (the server checks it again on send).
  const rangeError =
    asset && cents > 0 && (cents < asset.minUsdCents || cents > asset.maxUsdCents)
      ? `With ${asset.symbol} on ${networkShort(asset.network)}, the price must be between ${formatUsdCents(asset.minUsdCents)} and ${formatUsdCents(asset.maxUsdCents)}.`
      : null;

  const set = <K extends keyof Form>(k: K, val: Form[K]) => setForm((f) => ({ ...f, [k]: val }));

  function payload() {
    const swap = form.category === "crypto_swap" ? { assetKey: form.swapAssetKey || undefined, assetSymbol: form.swapSymbol, network: form.swapNetwork, amount: form.swapAmount } : undefined;
    return {
      id: draftId.current ?? undefined,
      role: form.role,
      title: form.title,
      category: form.category,
      description: form.description,
      priceUsdCents: cents || undefined,
      assetKey: form.assetKey || undefined,
      deliveryWindowDays: form.deliveryWindowDays,
      swapDetails: swap,
      counterparty: form.counterparty,
      message: form.message,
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
      if (form.category === "crypto_swap" && form.swapAssetKey && form.swapAssetKey === form.assetKey) return "The buyer pays with a different coin from the one the seller deposits.";
      if (!cents) return "Enter the price in USD.";
      if (!form.assetKey) return "Choose the crypto the buyer pays with.";
      if (asset && (cents < asset.minUsdCents || cents > asset.maxUsdCents)) {
        return `With ${asset.symbol} the price must be between ${formatUsdCents(asset.minUsdCents, { whole: true })} and ${formatUsdCents(asset.maxUsdCents, { whole: true })}.`;
      }
    }
    if (s === 3) {
      if (form.deliveryWindowDays < 1 || form.deliveryWindowDays > 60) return "The delivery window must be 1–60 days.";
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
                  ["buyer", ShoppingCart, "I'm buying", "You pay Es-crow; the seller is paid only after you accept."],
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
                <p className="text-xs text-muted-foreground">Es-crow is for digital products only. No physical goods or shipping.</p>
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
                  <p className="text-sm font-medium text-navy-900">What the seller deposits</p>
                  <p className="text-xs text-muted-foreground">
                    Both sides pay into escrow: the buyer pays the price, the seller deposits this coin. Once our team has confirmed both, each side receives the other&apos;s in their Es-crow balance.
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                    <TextField id="swapAmount" label="Amount" value={form.swapAmount} onChange={(v) => set("swapAmount", v.replace(/[^\d.]/g, ""))} placeholder="0.5" inputMode="decimal" />
                    <div className="space-y-1.5">
                      <Label htmlFor="swapAsset">Coin and network</Label>
                      <select
                        id="swapAsset"
                        value={form.swapAssetKey}
                        onChange={(e) => {
                          const a = assets?.find((x) => x.key === e.target.value);
                          setForm((f) => ({ ...f, swapAssetKey: e.target.value, swapSymbol: a?.symbol ?? "", swapNetwork: a?.network ?? "" }));
                        }}
                        className="h-11 w-full rounded-md border bg-white px-3 text-sm"
                      >
                        <option value="">Choose…</option>
                        {(assets ?? []).map((a) => (
                          <option key={a.key} value={a.key}>
                            {a.symbol} · {networkShort(a.network)}
                          </option>
                        ))}
                      </select>
                    </div>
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
              {rangeError && <p className="text-sm text-destructive">{rangeError}</p>}
            </>
          )}

          {step === 3 && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="days">{form.category === "crypto_swap" ? "Seller deposits within" : "Seller delivers within"}</Label>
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
                  <span className="text-sm text-muted-foreground">days after the buyer&apos;s payment is confirmed</span>
                </div>
              </div>
              <p className="rounded-xl border bg-surface p-4 text-sm text-muted-foreground">
                {form.role === "seller"
                  ? "When the deal completes, your payment goes to your Es-crow balance. You can withdraw it to your own wallet at any time."
                  : "If the deal is refunded, the money goes back to your Es-crow balance, ready to withdraw."}
              </p>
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

      <SummaryPanel form={form} cents={cents} asset={asset} />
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

function SummaryPanel({ form, cents, asset }: { form: Form; cents: number; asset?: { symbol: string; network: string } }) {
  const rows = useMemo(
    () => [
      ["You are", form.role === "seller" ? "Selling" : "Buying"],
      ["Item", form.title || "—"],
      ["Category", CATEGORY_LABELS[form.category]],
      ["Price", cents ? formatUsdCents(cents) : "—"],
      ["Paid in", asset ? `${asset.symbol} · ${networkShort(asset.network)}` : "—"],
      ...(form.category === "crypto_swap"
        ? ([["Seller deposits", form.swapAssetKey ? `${form.swapAmount || "?"} ${form.swapSymbol} · ${networkShort(form.swapNetwork)}` : "—"]] as [string, string][])
        : []),
      [form.category === "crypto_swap" ? "Deposit within" : "Delivery", `${form.deliveryWindowDays} days`],
    ],
    [form, cents, asset],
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
