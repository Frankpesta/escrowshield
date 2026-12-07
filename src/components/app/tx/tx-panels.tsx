"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import QRCode from "qrcode";
import { AlertTriangle, CheckCircle2, Clock, FileText, Hourglass, Loader2, Paperclip, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { TX_LIMITS } from "../../../../convex/lib/txRules";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/auth/form-bits";
import { errorMessage } from "@/lib/convex-error";
import { formatUsdCents, networkShort } from "@/lib/format";
import { fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";
import { Countdown, CopyButton, MonoValue, useNow } from "./bits";
import { checkTxFile, useTxUpload } from "./use-tx-upload";
import { CounterDialog, DeclineDialog, AcceptDeliveryDialog } from "./tx-dialogs";
import { DisputeThread } from "./dispute-thread";

export type Detail = NonNullable<FunctionReturnType<typeof api.transactions.get>>;

export function Panel({ tone = "default", icon: Icon, title, children }: { tone?: "default" | "success" | "warning" | "danger"; icon?: typeof Clock; title: string; children: React.ReactNode }) {
  const tones = {
    default: "border-navy-100",
    success: "border-emerald-200 bg-emerald-50/40",
    warning: "border-amber-200 bg-amber-50/50",
    danger: "border-red-200 bg-red-50/40",
  };
  return (
    <section className={cn("rounded-2xl border bg-white p-6", tones[tone])}>
      <div className="flex items-center gap-2">
        {Icon && <Icon className="size-5 text-navy-700" />}
        <h2 className="text-lg font-semibold text-navy-900">{title}</h2>
      </div>
      <div className="mt-3 text-sm text-slate-700">{children}</div>
    </section>
  );
}

/** Picks the main panel for the current status and the caller's role. */
export function ContextPanel({ d }: { d: Detail }) {
  const has = (a: string) => d.actions.includes(a);
  switch (d.status) {
    case "draft":
      return (
        <Panel icon={FileText} title="This deal is a draft">
          <p>Only you can see it. Finish the details and send the invite when you&apos;re ready.</p>
          <Button asChild className="mt-4">
            <Link href={`/app/transactions/new?draft=${d.id}`}>Continue editing</Link>
          </Button>
        </Panel>
      );
    case "pending_acceptance":
    case "negotiating":
      if (has("accept_terms")) return <TermsReview d={d} />;
      if (has("share_invite")) return <InvitePending d={d} />;
      return (
        <Panel icon={Hourglass} title={`Waiting for @${d.other?.username ?? "the other party"}`}>
          <p>You proposed version {d.currentVersion?.version} of the terms. They can accept, counter or decline.</p>
          {d.inviteExpiresAt && (
            <p className="mt-2 text-muted-foreground">
              Expires in <Countdown to={d.inviteExpiresAt} />.
            </p>
          )}
        </Panel>
      );
    case "awaiting_payment":
      return d.role === "buyer" ? (
        <PaymentPanel d={d} />
      ) : (
        <Panel icon={Hourglass} title="Waiting for the buyer's payment">
          <p>Terms are locked. The buyer pays Es-crow; we&apos;ll tell you as soon as the payment is confirmed. <strong>Don&apos;t deliver yet.</strong></p>
          {d.paymentDeadline && (
            <p className="mt-2 text-muted-foreground">
              Payment window closes in <Countdown to={d.paymentDeadline} />.
            </p>
          )}
        </Panel>
      );
    case "payment_submitted":
      return (
        <Panel icon={ShieldCheck} title="Payment being verified">
          <p>
            {d.role === "buyer" ? "Thanks. " : "The buyer says they've paid. "}
            Our team is checking the transaction on the blockchain. This usually happens during staffed hours. {d.role === "seller" && <strong>Don&apos;t deliver until it&apos;s confirmed.</strong>}
          </p>
          {d.paymentTxHash && d.asset && (
            <div className="mt-3">
              <p className="text-xs text-muted-foreground">Transaction hash</p>
              <MonoValue value={d.paymentTxHash} href={d.asset.explorerTxUrl.replace("{hash}", d.paymentTxHash)} />
            </div>
          )}
        </Panel>
      );
    case "underpaid":
      return d.role === "buyer" ? (
        <TopupPanel d={d} />
      ) : (
        <Panel tone="warning" icon={AlertTriangle} title="Partly paid">
          <p>The buyer paid less than the amount due and has been asked to top up. Don&apos;t deliver until we confirm the payment is secured.</p>
        </Panel>
      );
    case "funded":
      if (d.cancelRequest) {
        return (
          <Panel tone="warning" icon={AlertTriangle} title="Cancelled after the delivery window">
            <p>
              {d.cancelRequest.byMe
                ? "You cancelled because the delivery window ended. Our team will refund your payment to your Es-crow balance."
                : "The buyer cancelled because your delivery window ended. Our team will refund the buyer, so you can no longer deliver."}
            </p>
          </Panel>
        );
      }
      if (d.terms.category === "crypto_swap") return d.role === "seller" ? <SwapDepositPanel d={d} /> : <BuyerSwapFunded d={d} />;
      return d.role === "seller" ? <DeliveryForm d={d} /> : <BuyerFunded d={d} />;
    case "delivered":
      return <DeliveredPanel d={d} />;
    case "accepted":
      return (
        <Panel tone="success" icon={CheckCircle2} title="Accepted. Es-crow is processing the payout">
          <p>
            {d.terms.category === "crypto_swap" && d.terms.swapDetails
              ? d.role === "seller"
                ? "Both deposits are confirmed. Our team will release the buyer's payment to your Es-crow balance."
                : `Both deposits are confirmed. Our team will release the ${d.terms.swapDetails.amount} ${d.terms.swapDetails.assetSymbol} to your Es-crow balance.`
              : d.role === "seller"
                ? "Our team will release your payment to your Es-crow balance. You'll get an email, and you can withdraw it straight away."
                : "Thanks for confirming. The seller will be paid by our team."}
          </p>
        </Panel>
      );
    case "disputed":
      return <DisputeThread txId={d.id as Id<"transactions">} />;
    case "on_hold":
      return (
        <Panel tone="warning" icon={Clock} title="On hold">
          <p>Our team has paused this deal while they check something. Nothing is needed from you unless we get in touch.</p>
        </Panel>
      );
    case "completed":
      return (
        <Panel tone="success" icon={CheckCircle2} title="Completed">
          <p>The payout was sent.</p>
          {d.payoutTxHash && d.asset && <MonoValue className="mt-2" value={d.payoutTxHash} href={d.asset.explorerTxUrl.replace("{hash}", d.payoutTxHash)} />}
        </Panel>
      );
    case "refunded":
      return (
        <Panel icon={CheckCircle2} title="Refunded">
          <p>The buyer was refunded.</p>
          {d.refundTxHash && d.asset && <MonoValue className="mt-2" value={d.refundTxHash} href={d.asset.explorerTxUrl.replace("{hash}", d.refundTxHash)} />}
        </Panel>
      );
    case "cancelled":
    case "expired":
      return (
        <Panel icon={X} title={d.status === "cancelled" ? "Cancelled" : "Expired"}>
          <p>This deal is closed. No money was taken.</p>
        </Panel>
      );
  }
}

function InvitePending({ d }: { d: Detail }) {
  const regenerate = useMutation(api.transactions.regenerateInvite);
  const [link, setLink] = useState<string | null>(null);
  return (
    <Panel icon={Hourglass} title="Waiting for the other party to join">
      <p>{d.inviteEmail ? `We emailed an invite to ${d.inviteEmail}.` : "Share your private invite link with the other party."}</p>
      {d.inviteExpiresAt && (
        <p className="mt-1 text-muted-foreground">
          The invite expires in <Countdown to={d.inviteExpiresAt} />.
        </p>
      )}
      {link ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border bg-surface p-2">
          <span className="min-w-0 flex-1 truncate font-mono text-xs">{link}</span>
          <CopyButton value={link} label="Copy invite link" />
        </div>
      ) : (
        <Button
          variant="outline"
          className="mt-4"
          onClick={async () => {
            try {
              setLink((await regenerate({ id: d.id as Id<"transactions"> })).inviteUrl);
            } catch (e) {
              toast.error(errorMessage(e));
            }
          }}
        >
          Get a new invite link
        </Button>
      )}
      {link && <p className="mt-2 text-xs text-muted-foreground">Any earlier link no longer works.</p>}
    </Panel>
  );
}

/** Money model v3: payouts and refunds go to the in-app balance, so only a swap buyer gives a wallet. */
function AddressFields({ d }: { d: Detail; recv: string; setRecv: (v: string) => void }) {
  const swap = d.terms.category === "crypto_swap" && d.terms.swapDetails;
  return (
    <p className="rounded-xl border bg-surface p-4 text-sm text-muted-foreground">
      {swap
        ? d.role === "seller"
          ? `After the buyer's payment is secured, you deposit ${swap.amount} ${swap.assetSymbol} into escrow. Once both are confirmed, you receive the payment and the buyer receives your coins, each in your Es-crow balance.`
          : `You pay first. The seller then deposits ${swap.amount} ${swap.assetSymbol} into escrow. Once both are confirmed, you receive the coins in your Es-crow balance.`
        : d.role === "seller"
          ? "When the deal completes, your payment goes to your Es-crow balance, ready to withdraw."
          : "If the deal is refunded, the money goes back to your Es-crow balance."}
    </p>
  );
}

function TermsReview({ d }: { d: Detail }) {
  const accept = useMutation(api.terms.accept);
  const [recv, setRecv] = useState(d.swapReceivingAddress ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"counter" | "decline" | null>(null);
  const v = d.currentVersion!;
  async function onAccept() {
    setBusy(true);
    setError(null);
    try {
      await accept({ txId: d.id as Id<"transactions">, version: v.version, swapReceivingAddress: recv || undefined });
      toast.success("Terms agreed. The deal is locked.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel icon={FileText} title={v.version === 1 ? "Review the terms" : `Counter-offer (version ${v.version})`}>
      <p>
        @{d.other?.username} {v.version === 1 ? "invited you to this deal" : "proposed changes"}. Accept to lock the terms, counter with changes, or decline.
      </p>
      {v.changes.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
          {v.changes.map((c) => (
            <li key={c}>• Changed {c}</li>
          ))}
        </ul>
      )}
      {v.message && <p className="mt-3 rounded-lg bg-surface p-3 italic">&ldquo;{v.message}&rdquo;</p>}
      <div className="mt-4">
        <AddressFields d={d} recv={recv} setRecv={setRecv} />
      </div>
      <FormError message={error} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onAccept} disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />} Accept terms
        </Button>
        <Button variant="outline" onClick={() => setDialog("counter")}>
          Propose changes
        </Button>
        <Button variant="ghost" className="text-red-700 hover:bg-red-50" onClick={() => setDialog("decline")}>
          Decline
        </Button>
      </div>
      <CounterDialog open={dialog === "counter"} onOpenChange={(o) => setDialog(o ? "counter" : null)} d={d} recv={recv} />
      <DeclineDialog open={dialog === "decline"} onOpenChange={(o) => setDialog(o ? "decline" : null)} txId={d.id as Id<"transactions">} />
    </Panel>
  );
}

function QR({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 1, width: 200, color: { dark: "#0B1830", light: "#FFFFFF" } }).then(setSrc, () => setSrc(null));
  }, [value]);
  // eslint-disable-next-line @next/next/no-img-element -- generated data URL
  return src ? <img src={src} alt="QR code of the payment address" className="size-40 rounded-lg border bg-white p-1" /> : <Skeleton className="size-40" />;
}

function PaymentPanel({ d }: { d: Detail }) {
  const txId = d.id as Id<"transactions">;
  const info = useAuthedQuery(api.payments.info, { txId });
  const refresh = useMutation(api.payments.refreshQuote);
  const submit = useMutation(api.payments.submit);
  const [hash, setHash] = useState("");
  const [confirmNet, setConfirmNet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const now = useNow(1000);
  const refreshing = useRef(false);

  // Keep a live quote: fetch on open, and again when it is about to expire.
  const needsQuote = info && info.status === "awaiting_payment" && (!info.quote || info.quote.expiresAt - now < 60_000);
  useEffect(() => {
    if (!needsQuote || refreshing.current) return;
    refreshing.current = true;
    refresh({ txId })
      .then(() => setQuoteError(null))
      .catch((e) => setQuoteError(errorMessage(e)))
      .finally(() => setTimeout(() => (refreshing.current = false), 5_000));
  }, [needsQuote, refresh, txId]);

  if (!info) return <Skeleton className="h-96 w-full rounded-2xl" />;
  const q = info.quote;
  const amount = q?.amountDueDisplay;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await submit({ txId, txHash: hash });
      toast.success("Thanks. We're verifying your payment.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel icon={ShieldCheck} title="Pay Es-crow">
      {info.isTestAddress && (
        <div role="alert" className="mb-4 rounded-lg border-2 border-red-400 bg-red-50 p-3 font-semibold text-red-800">
          TEST DEPLOYMENT: this asset has no real receiving address. Do not send any funds.
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-4">
          <div>
            <p className="text-xs text-muted-foreground">Send exactly</p>
            {quoteError ? (
              <p className="text-destructive">{quoteError}</p>
            ) : amount ? (
              <div className="flex items-center gap-1">
                <span className="font-mono text-2xl font-bold text-navy-900">
                  {amount} {info.asset.symbol}
                </span>
                <CopyButton value={amount} label="Copy amount" />
              </div>
            ) : (
              <Skeleton className="h-8 w-48" />
            )}
            <p className="text-xs text-muted-foreground">
              = {formatUsdCents(info.buyerPaysUsdCents)}
              {q && ` at $${Number(q.usdPerUnit).toLocaleString("en-US", { maximumFractionDigits: 6 })} per ${info.asset.symbol}`}
            </p>
            {q && (
              <p className="mt-1 text-xs">
                Quote refreshes in <Countdown to={q.expiresAt} className="font-semibold" />. Pay the amount shown when you send.
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">To this {info.asset.network} address</p>
            {info.receivingAddress && <MonoValue value={info.receivingAddress} full className="font-semibold" />}
            {info.receivingMemo && (
              <p className="mt-1 text-sm">
                Memo / tag (required): <MonoValue value={info.receivingMemo} full />
              </p>
            )}
          </div>
          <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <p>
              Send only <strong>{info.asset.symbol}</strong> on <strong>{info.asset.network}</strong> ({networkShort(info.asset.network)}). Other coins or networks can be lost permanently.
            </p>
          </div>
          {info.paymentDeadline && (
            <p className="text-muted-foreground">
              Payment window closes in <Countdown to={info.paymentDeadline} /> ({fmtDateTime(info.paymentDeadline)}).
            </p>
          )}
        </div>
        {info.receivingAddress && <QR value={info.receivingAddress} />}
      </div>

      <form onSubmit={onSubmit} className="mt-6 space-y-3 border-t pt-5">
        <p className="font-medium text-navy-900">Already sent it?</p>
        <div className="space-y-1">
          <Label htmlFor="hash">Transaction hash (TXID)</Label>
          <Input id="hash" className="font-mono text-sm" value={hash} onChange={(e) => setHash(e.target.value.trim())} placeholder={info.asset.key.endsWith("_TRON") || info.asset.key === "BTC" ? "64 hex characters" : "0x…"} spellCheck={false} />
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-emerald-600" checked={confirmNet} onChange={(e) => setConfirmNet(e.target.checked)} />
          <span>I sent {info.asset.symbol} on {info.asset.network} to the address above.</span>
        </label>
        <FormError message={error} />
        <Button type="submit" disabled={!hash || !confirmNet || busy || info.isTestAddress && process.env.NODE_ENV === "production"}>
          {busy && <Loader2 className="size-4 animate-spin" />} I&apos;ve paid
        </Button>
      </form>
    </Panel>
  );
}

/** Underpaid: the buyer sends the shortfall to the same address and submits the new hash. */
function TopupPanel({ d }: { d: Detail }) {
  const txId = d.id as Id<"transactions">;
  const info = useAuthedQuery(api.payments.info, { txId });
  const submit = useMutation(api.payments.submitTopup);
  const [hash, setHash] = useState("");
  const [confirmNet, setConfirmNet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!info) return <Skeleton className="h-80 w-full rounded-2xl" />;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await submit({ txId, txHash: hash });
      toast.success("Thanks. We're verifying your top-up.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel tone="warning" icon={AlertTriangle} title="Top up your payment">
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-4">
          <p>
            We received <strong className="font-mono">{info.amountReceivedDisplay} {info.asset.symbol}</strong>, which is less than the{" "}
            <span className="font-mono">{info.quote?.amountDueDisplay} {info.asset.symbol}</span> due at your locked rate.
          </p>
          <div>
            <p className="text-xs text-muted-foreground">Send the difference</p>
            <div className="flex items-center gap-1">
              <span className="font-mono text-2xl font-bold text-navy-900">
                {info.shortfallDisplay} {info.asset.symbol}
              </span>
              {info.shortfallDisplay && <CopyButton value={info.shortfallDisplay} label="Copy amount" />}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">To the same {info.asset.network} address</p>
            {info.receivingAddress && <MonoValue value={info.receivingAddress} full className="font-semibold" />}
            {info.receivingMemo && (
              <p className="mt-1 text-sm">
                Memo / tag (required): <MonoValue value={info.receivingMemo} full />
              </p>
            )}
          </div>
          <p className="text-muted-foreground">If you can&apos;t top up, contact support and we&apos;ll refund what we received to your Es-crow balance.</p>
        </div>
        {info.receivingAddress && <QR value={info.receivingAddress} />}
      </div>
      <form onSubmit={onSubmit} className="mt-6 space-y-3 border-t border-amber-200 pt-5">
        <div className="space-y-1">
          <Label htmlFor="topup-hash">Top-up transaction hash (TXID)</Label>
          <Input id="topup-hash" className="bg-white font-mono text-sm" value={hash} onChange={(e) => setHash(e.target.value.trim())} spellCheck={false} />
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-emerald-600" checked={confirmNet} onChange={(e) => setConfirmNet(e.target.checked)} />
          <span>I sent {info.asset.symbol} on {info.asset.network} to the address above.</span>
        </label>
        <FormError message={error} />
        <Button type="submit" disabled={!hash || !confirmNet || busy}>
          {busy && <Loader2 className="size-4 animate-spin" />} I&apos;ve sent the top-up
        </Button>
      </form>
    </Panel>
  );
}

/** Two-sided swap, seller side: deposit the swap coin into escrow once the buyer's payment is secured. */
function SwapDepositPanel({ d }: { d: Detail }) {
  const txId = d.id as Id<"transactions">;
  const info = useAuthedQuery(api.payments.info, { txId });
  const submit = useMutation(api.payments.submitSwapDeposit);
  const [hash, setHash] = useState("");
  const [confirmNet, setConfirmNet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!info) return <Skeleton className="h-80 w-full rounded-2xl" />;
  const dep = info.sellerDeposit;
  // Swaps agreed before two-sided deposits keep the old "send to the buyer" delivery.
  if (!dep) return <DeliveryForm d={d} />;

  if (dep.confirmed) {
    return (
      <Panel tone="success" icon={CheckCircle2} title="Your deposit is confirmed">
        <p>Both sides are in escrow. Our team will release the swap shortly.</p>
      </Panel>
    );
  }
  if (dep.pendingTxHash) {
    return (
      <Panel icon={Clock} title="We're checking your deposit">
        <p>
          Our team is confirming your transfer on {dep.asset.network}. Transaction: <MonoValue value={dep.pendingTxHash} />
        </p>
      </Panel>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await submit({ txId, txHash: hash });
      toast.success("Thanks. We're checking your deposit.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const partial = Number(dep.received) > 0;
  return (
    <Panel tone={partial ? "warning" : "default"} icon={partial ? AlertTriangle : ShieldCheck} title={partial ? "Send the rest of your deposit" : "Deposit your coins into escrow"}>
      {dep.isTestAddress && (
        <div role="alert" className="mb-4 rounded-lg border-2 border-red-400 bg-red-50 p-3 font-semibold text-red-800">
          TEST DEPLOYMENT: this asset has no real receiving address. Do not send any funds.
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-4">
          <p>
            The buyer&apos;s payment is secured. {partial ? `We've received ${dep.received} of the ${dep.amountDue} ${dep.asset.symbol} you agreed. Send the rest:` : "Now send exactly:"}
          </p>
          <div className="flex items-center gap-1">
            <span className="font-mono text-2xl font-bold text-navy-900">
              {dep.remaining} {dep.asset.symbol}
            </span>
            <CopyButton value={dep.remaining} label="Copy amount" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">To this Es-crow address on {dep.asset.network}</p>
            {dep.receivingAddress && <MonoValue value={dep.receivingAddress} full className="font-semibold" />}
            {dep.receivingMemo && (
              <p className="mt-1 text-sm">
                Memo / tag (required): <MonoValue value={dep.receivingMemo} full />
              </p>
            )}
          </div>
          {d.deliveryDeadline && (
            <p className="text-muted-foreground">
              Deposit within <Countdown to={d.deliveryDeadline} expiredText="the deadline has passed" />. If you don&apos;t, the buyer can cancel and be refunded.
            </p>
          )}
        </div>
        {dep.receivingAddress && <QR value={dep.receivingAddress} />}
      </div>
      <form onSubmit={onSubmit} className="mt-6 space-y-3 border-t pt-5">
        <div className="space-y-1">
          <Label htmlFor="dep-hash">Transaction hash (TXID)</Label>
          <Input id="dep-hash" className="bg-white font-mono text-sm" value={hash} onChange={(e) => setHash(e.target.value.trim())} spellCheck={false} />
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-emerald-600" checked={confirmNet} onChange={(e) => setConfirmNet(e.target.checked)} />
          <span>
            I sent {dep.asset.symbol} on {dep.asset.network} to the address above.
          </span>
        </label>
        <FormError message={error} />
        <Button type="submit" disabled={!hash || !confirmNet || busy}>
          {busy && <Loader2 className="size-4 animate-spin" />} I&apos;ve sent my deposit
        </Button>
      </form>
    </Panel>
  );
}

/** Two-sided swap, buyer side: the payment is secured; waiting for the seller's deposit. */
function BuyerSwapFunded({ d }: { d: Detail }) {
  const info = useAuthedQuery(api.payments.info, { txId: d.id as Id<"transactions"> });
  const dep = info?.sellerDeposit;
  if (info && !dep) return <BuyerFunded d={d} />;
  return (
    <Panel tone="success" icon={ShieldCheck} title="Your payment is secured">
      {!dep ? (
        <Skeleton className="h-6 w-2/3" />
      ) : dep.confirmed ? (
        <p>The seller&apos;s {dep.amountDue} {dep.asset.symbol} is in escrow too. Our team will release the swap shortly.</p>
      ) : dep.pendingTxHash ? (
        <p>The seller says they&apos;ve deposited the {dep.asset.symbol}. Our team is checking it.</p>
      ) : (
        <p>
          Now the seller deposits {dep.amountDue} {dep.asset.symbol} into escrow
          {Number(dep.received) > 0 ? ` (${dep.received} received so far)` : ""}. You&apos;ll be told as soon as it&apos;s confirmed.
        </p>
      )}
      {d.deliveryDeadline && !dep?.confirmed && (
        <p className="mt-2 text-muted-foreground">
          The seller has <Countdown to={d.deliveryDeadline} expiredText="missed the deadline" /> to deposit ({fmtDateTime(d.deliveryDeadline)}).
        </p>
      )}
      {d.cancelRequest && <p className="mt-2 font-medium">You cancelled because the seller didn&apos;t deposit in time. Our team will refund you to your Es-crow balance.</p>}
    </Panel>
  );
}

function BuyerFunded({ d }: { d: Detail }) {
  return (
    <Panel tone="success" icon={ShieldCheck} title="Payment secured">
      <p>Your payment is held by Es-crow. The seller has been told to deliver.</p>
      {d.deliveryDeadline && (
        <p className="mt-2 text-muted-foreground">
          Delivery due in <Countdown to={d.deliveryDeadline} expiredText="overdue" /> ({fmtDateTime(d.deliveryDeadline)}).
        </p>
      )}
      {d.cancelRequest && <p className="mt-2 font-medium">You cancelled because the delivery was late. Our team will refund you to your Es-crow balance.</p>}
    </Panel>
  );
}

const METHODS = [
  ["domain_push", "Domain push / transfer"],
  ["credentials", "Account credentials handed over"],
  ["file", "Files uploaded"],
  ["other", "Other"],
] as const;

function DeliveryForm({ d }: { d: Detail }) {
  const txId = d.id as Id<"transactions">;
  const swap = d.terms.category === "crypto_swap";
  const deliver = useMutation(api.deliveries.markDelivered);
  const upload = useTxUpload(txId);
  const [method, setMethod] = useState<"domain_push" | "credentials" | "file" | "other" | "crypto_sent">(swap ? "crypto_sent" : "domain_push");
  const [notes, setNotes] = useState("");
  const [hash, setHash] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const attachmentIds = files.length ? await upload(files, "delivery_proof") : [];
      await deliver({ txId, method, notes, txHash: swap ? hash : undefined, attachmentIds });
      toast.success("Marked as delivered. The buyer has been notified.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel tone="success" icon={ShieldCheck} title="Payment secured: deliver now">
      <p>
        The buyer&apos;s payment is held by Es-crow. Deliver as agreed{d.deliveryDeadline && <> within <Countdown to={d.deliveryDeadline} expiredText="(overdue)" /></>}, then record it here.
      </p>
      {swap && d.swapReceivingAddress && (
        <div className="mt-3 rounded-lg border bg-surface p-3">
          <p className="text-xs text-muted-foreground">
            Send {d.terms.swapDetails?.amount} {d.terms.swapDetails?.assetSymbol} on {d.terms.swapDetails?.network} to the buyer:
          </p>
          <MonoValue value={d.swapReceivingAddress} full />
        </div>
      )}
      <form onSubmit={onSubmit} className="mt-4 space-y-4">
        {!swap && (
          <div className="space-y-1.5">
            <Label htmlFor="method">How did you deliver?</Label>
            <select id="method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className="h-10 w-full rounded-md border bg-transparent px-3 text-sm">
              {METHODS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        )}
        {swap && (
          <div className="space-y-1.5">
            <Label htmlFor="shash">Transaction hash of your send</Label>
            <Input id="shash" className="font-mono text-sm" value={hash} onChange={(e) => setHash(e.target.value.trim())} spellCheck={false} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="notes">Delivery details for the buyer</Label>
          <Textarea id="notes" rows={4} maxLength={TX_LIMITS.deliveryNotes.max} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What you delivered and how the buyer can check it. Don't paste passwords here if you can share them another secure way." />
        </div>
        <FilePicker files={files} setFiles={setFiles} onError={setError} />
        <FormError message={error} />
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />} Mark as delivered
        </Button>
      </form>
    </Panel>
  );
}

export function FilePicker({ files, setFiles, onError, id = "files" }: { files: File[]; setFiles: (f: File[]) => void; onError: (m: string | null) => void; id?: string }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted/50">
        <Paperclip className="size-4" /> Attach files
      </label>
      <input
        id={id}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])];
          e.target.value = "";
          const bad = picked.map(checkTxFile).find(Boolean);
          if (bad) return onError(bad);
          if (files.length + picked.length > TX_LIMITS.files.maxPerUpload) return onError("Attach at most 10 files.");
          onError(null);
          setFiles([...files, ...picked]);
        }}
      />
      {files.length > 0 && (
        <ul className="space-y-1 text-xs">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2">
              <FileText className="size-3.5" /> <span className="truncate">{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DeliveredPanel({ d }: { d: Detail }) {
  const [open, setOpen] = useState(false);
  const del = d.delivery;
  return (
    <Panel icon={CheckCircle2} title={d.role === "buyer" ? "The seller has delivered: check it" : "Delivered: waiting for the buyer"}>
      {del && (
        <div className="space-y-2 rounded-lg border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Delivered {fmtDateTime(del.at)}</p>
          <p className="whitespace-pre-wrap">{del.notes}</p>
          {del.txHash && <MonoValue value={del.txHash} />}
          {del.files.length > 0 && (
            <ul className="space-y-1">
              {del.files.map((f) => (
                <li key={f.id}>
                  <a href={f.url ?? "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-emerald-700 hover:underline">
                    <Paperclip className="size-3.5" /> {f.fileName}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {d.role === "buyer" ? (
        <>
          <p className="mt-3">If everything matches the agreed terms, accept to release the payment. If something is wrong, open a dispute instead. Don&apos;t accept until you&apos;ve checked.</p>
          <div className="mt-4 flex gap-2">
            <Button onClick={() => setOpen(true)}>Accept delivery</Button>
          </div>
          <AcceptDeliveryDialog open={open} onOpenChange={setOpen} txId={d.id as Id<"transactions">} />
        </>
      ) : (
        <p className="mt-3">The buyer is checking your delivery. Once they accept, our team sends your payout.</p>
      )}
    </Panel>
  );
}
