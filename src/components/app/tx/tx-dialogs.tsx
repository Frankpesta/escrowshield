"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { TX_LIMITS } from "../../../../convex/lib/txRules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormError } from "@/components/auth/form-bits";
import { errorMessage } from "@/lib/convex-error";
import { networkShort } from "@/lib/format";
import { FEE_PAYER_LABEL } from "@/lib/tx-format";
import type { Detail } from "./tx-panels";

type Open = { open: boolean; onOpenChange: (o: boolean) => void };

function useAction<A>(fn: (a: A) => Promise<unknown>, success: string, done: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (a: A) => {
    setBusy(true);
    setError(null);
    try {
      await fn(a);
      toast.success(success);
      done();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export function CounterDialog({ open, onOpenChange, d, address, memo, recv }: Open & { d: Detail; address: string; memo: string; recv: string }) {
  const counter = useMutation(api.terms.counter);
  const assets = useQuery(api.assets.listEnabled);
  const [price, setPrice] = useState(String(d.terms.priceUsdCents / 100));
  const [assetKey, setAssetKey] = useState(d.terms.assetKey);
  const [feePayer, setFeePayer] = useState(d.terms.feePayer);
  const [days, setDays] = useState(d.terms.deliveryWindowDays);
  const [description, setDescription] = useState(d.terms.description);
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAction(counter, "Counter-offer sent.", () => onOpenChange(false));
  const cents = Math.round(Number(price.replace(/[,$\s]/g, "")) * 100) || 0;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Propose changes</DialogTitle>
          <DialogDescription>The other party can accept your version, counter again or decline. Your wallet entered above is included.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="c-price">Price (USD)</Label>
            <Input id="c-price" className="font-mono" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="c-days">Delivery (days)</Label>
            <Input id="c-days" type="number" min={1} max={60} value={days} onChange={(e) => setDays(Math.round(Number(e.target.value) || 0))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="c-asset">Paid in</Label>
            <select id="c-asset" className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={assetKey} onChange={(e) => setAssetKey(e.target.value)}>
              {(assets ?? []).map((a) => (
                <option key={a.key} value={a.key}>
                  {a.symbol} · {networkShort(a.network)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="c-fee">Escrow fee</Label>
            <select id="c-fee" className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={feePayer} onChange={(e) => setFeePayer(e.target.value as typeof feePayer)}>
              {(Object.keys(FEE_PAYER_LABEL) as (keyof typeof FEE_PAYER_LABEL)[]).map((p) => (
                <option key={p} value={p}>
                  {FEE_PAYER_LABEL[p]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-desc">Description</Label>
          <Textarea id="c-desc" rows={4} maxLength={TX_LIMITS.description.max} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-msg">Message (optional)</Label>
          <Textarea id="c-msg" rows={2} maxLength={TX_LIMITS.message.max} value={message} onChange={(e) => setMessage(e.target.value)} />
        </div>
        {assetKey !== d.terms.assetKey && <p className="text-xs text-amber-800">You changed the asset: make sure your wallet above is valid on the new network.</p>}
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              run({
                txId: d.id as Id<"transactions">,
                terms: { ...d.terms, priceUsdCents: cents, assetKey, feePayer, deliveryWindowDays: days, description },
                message: message || undefined,
                myAddress: address || undefined,
                myMemo: memo || undefined,
                swapReceivingAddress: recv || undefined,
              })
            }
          >
            {busy && <Loader2 className="size-4 animate-spin" />} Send counter-offer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeclineDialog({ open, onOpenChange, txId }: Open & { txId: Id<"transactions"> }) {
  const decline = useMutation(api.terms.decline);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction(decline, "Deal declined.", () => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Decline this deal?</DialogTitle>
          <DialogDescription>The deal is closed for both of you. This can&apos;t be undone; a new deal would be needed.</DialogDescription>
        </DialogHeader>
        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" aria-label="Reason" />
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep negotiating
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => run({ txId, reason: reason || undefined })}>
            Decline deal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CancelDialog({ open, onOpenChange, txId }: Open & { txId: Id<"transactions"> }) {
  const cancel = useMutation(api.transactions.cancel);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction(cancel, "Deal cancelled.", () => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this deal?</DialogTitle>
          <DialogDescription>
            The deal closes for both parties. If you&apos;ve already sent crypto, don&apos;t cancel: submit your transaction hash on the payment page instead.
          </DialogDescription>
        </DialogHeader>
        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Tell the other party why" aria-label="Reason" />
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep deal
          </Button>
          <Button variant="destructive" disabled={busy || reason.trim().length < 3} onClick={() => run({ id: txId, reason })}>
            Cancel deal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const REASONS = [
  ["not_received", "I didn't receive it"],
  ["not_as_described", "Not as described"],
  ["access_revoked", "Access was taken back"],
  ["other", "Something else"],
] as const;

export function DisputeDialog({ open, onOpenChange, txId }: Open & { txId: Id<"transactions"> }) {
  const openDispute = useMutation(api.deliveries.openDispute);
  const [reason, setReason] = useState<(typeof REASONS)[number][0]>("not_as_described");
  const [description, setDescription] = useState("");
  const { busy, error, run } = useAction(openDispute, "Dispute opened. Our team will review it.", () => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Open a dispute</DialogTitle>
          <DialogDescription>The funds stay locked while our team reviews both sides. Try the chat first if it might be a misunderstanding.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="d-reason">What went wrong?</Label>
          <select id="d-reason" className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
            {REASONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <Textarea rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Explain the problem in detail (at least 20 characters)." aria-label="Description" />
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Back
          </Button>
          <Button variant="destructive" disabled={busy || description.trim().length < 20} onClick={() => run({ txId, reason, description })}>
            Open dispute
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AcceptDeliveryDialog({ open, onOpenChange, txId }: Open & { txId: Id<"transactions"> }) {
  const accept = useMutation(api.deliveries.accept);
  const { busy, error, run } = useAction(accept, "Delivery accepted. Our team will release the payment.", () => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Accept the delivery?</DialogTitle>
          <DialogDescription>
            This tells our team to pay the seller. You can&apos;t open a dispute about the delivery after the payout is sent.
          </DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Not yet
          </Button>
          <Button disabled={busy} onClick={() => run({ txId })}>
            Yes, I received it as described
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RequestCancelDialog({ open, onOpenChange, txId }: Open & { txId: Id<"transactions"> }) {
  const request = useMutation(api.deliveries.requestCancel);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction(request, "Cancelled. Our team will refund you.", () => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel and get a refund?</DialogTitle>
          <DialogDescription>The seller missed the delivery window. Our team will refund your payment to your locked refund wallet.</DialogDescription>
        </DialogHeader>
        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" aria-label="Reason" />
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep waiting
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => run({ txId, reason })}>
            Cancel and refund
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
