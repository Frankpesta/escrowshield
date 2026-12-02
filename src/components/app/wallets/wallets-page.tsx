"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Loader2, Plus, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { MonoValue } from "@/components/app/tx/bits";
import { FormError } from "@/components/auth/form-bits";
import { errorMessage } from "@/lib/convex-error";

/** /app/wallets: saved payout & refund wallets, usable in any deal with one click. */
export function WalletsPage() {
  const wallets = useAuthedQuery(api.wallets.list);
  const [removing, setRemoving] = useState<{ id: Id<"payoutWallets">; label: string } | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Payout wallets</h1>
        <p className="mt-1 text-muted-foreground">Save the wallets you get paid or refunded to, then pick them in a deal with one click.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="rounded-2xl border bg-white">
          <h2 className="border-b px-5 py-4 font-semibold text-navy-900">Saved wallets</h2>
          {wallets === undefined ? (
            <div className="space-y-2 p-5">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : wallets.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center text-sm text-muted-foreground">
              <Wallet className="size-8" />
              <p>No wallets yet. Add one to use it in your next deal.</p>
            </div>
          ) : (
            <ul className="divide-y">
              {wallets.map((w) => (
                <li key={w.id} className="flex items-start justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="font-medium text-navy-900">
                      {w.label}{" "}
                      <span className="ml-1 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-navy-800">
                        {w.symbol} · {w.network}
                      </span>
                    </p>
                    <MonoValue value={w.address} href={w.explorerUrl ?? undefined} className="mt-1" />
                    {w.memo && <p className="text-xs text-muted-foreground">Memo: <span className="font-mono">{w.memo}</span></p>}
                  </div>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${w.label}`} onClick={() => setRemoving({ id: w.id, label: w.label })} className="text-muted-foreground hover:text-red-700">
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <AddWallet />
      </div>
      <RemoveDialog target={removing} onClose={() => setRemoving(null)} />
    </div>
  );
}

function AddWallet() {
  const assets = useQuery(api.assets.listEnabled);
  const add = useMutation(api.wallets.add);
  const [assetKey, setAssetKey] = useState("");
  const [address, setAddress] = useState("");
  const [memo, setMemo] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const asset = assets?.find((a) => a.key === assetKey);
  const formatOk = !asset || !address || new RegExp(asset.addressRegex).test(address);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!asset) return setError("Choose the coin and network.");
    if (!address) return setError("Enter the wallet address.");
    if (!formatOk) return setError(`That isn't a valid ${asset.symbol} address on ${asset.network}.`);
    setBusy(true);
    try {
      await add({ assetKey, address, memo: memo || undefined, label: label || `${asset.symbol} wallet` });
      toast.success("Wallet saved");
      setAddress("");
      setMemo("");
      setLabel("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="h-fit space-y-4 rounded-2xl border bg-white p-5" noValidate>
      <h2 className="font-semibold text-navy-900">Add a wallet</h2>
      <div className="space-y-1.5">
        <Label htmlFor="w-asset">Coin and network</Label>
        <select id="w-asset" value={assetKey} onChange={(e) => setAssetKey(e.target.value)} className="h-11 w-full rounded-lg border bg-white px-3 text-sm">
          <option value="">Choose…</option>
          {assets?.map((a) => (
            <option key={a.key} value={a.key}>
              {a.symbol} on {a.network}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="w-addr">Address</Label>
        <Input id="w-addr" className="h-11 font-mono text-sm" value={address} onChange={(e) => setAddress(e.target.value.trim())} spellCheck={false} aria-invalid={!formatOk} />
        {!formatOk && <p className="text-xs text-destructive">This doesn&apos;t look like a {asset?.symbol} address on {asset?.network}.</p>}
      </div>
      {asset?.memoRequired && (
        <div className="space-y-1.5">
          <Label htmlFor="w-memo">Memo / tag</Label>
          <Input id="w-memo" className="h-11 font-mono text-sm" value={memo} onChange={(e) => setMemo(e.target.value)} />
          <p className="text-xs text-muted-foreground">Required on this network. Without it, funds can be lost.</p>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="w-label">Name</Label>
        <Input id="w-label" className="h-11" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={asset ? `${asset.symbol} wallet` : "e.g. Ledger"} maxLength={40} />
      </div>
      <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Use a wallet you control. An exchange deposit address may not credit you if the network or memo is wrong.</p>
      <FormError message={error} />
      <Button type="submit" disabled={busy} className="w-full bg-emerald-600 text-white hover:bg-emerald-700">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Save wallet
      </Button>
    </form>
  );
}

function RemoveDialog({ target, onClose }: { target: { id: Id<"payoutWallets">; label: string } | null; onClose: () => void }) {
  const remove = useMutation(api.wallets.remove);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {target?.label}?</DialogTitle>
          <DialogDescription>It won&apos;t be offered in new deals. Deals where this wallet is already locked keep paying to it.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button
            className="bg-red-600 text-white hover:bg-red-700"
            disabled={busy}
            onClick={async () => {
              if (!target) return;
              setBusy(true);
              try {
                await remove({ id: target.id });
                toast.success("Wallet removed");
                onClose();
              } catch (e) {
                toast.error(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Remove wallet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
