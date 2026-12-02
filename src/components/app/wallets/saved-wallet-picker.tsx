"use client";

import Link from "next/link";
import { Check, Wallet } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { truncateMiddle } from "@/lib/format";
import { cn } from "@/lib/utils";

/** One-click fill from the user's saved payout wallets for this asset/network. */
export function SavedWalletPicker({
  assetKey,
  value,
  onPick,
}: {
  assetKey: string | undefined;
  value: string;
  onPick: (address: string, memo: string) => void;
}) {
  const wallets = useAuthedQuery(api.wallets.list);
  if (!assetKey || wallets === undefined) return null;
  const matching = wallets.filter((w) => w.assetKey === assetKey);
  if (!matching.length) {
    return (
      <p className="text-xs text-muted-foreground">
        <Wallet className="mr-1 inline size-3.5" />
        Save wallets once under{" "}
        <Link href="/app/wallets" className="font-medium text-emerald-700 hover:underline">
          Payout wallets
        </Link>{" "}
        to fill this in with one click.
      </p>
    );
  }
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">Use a saved wallet</p>
      <div className="flex flex-wrap gap-2">
        {matching.map((w) => {
          const on = value.trim() === w.address;
          return (
            <button
              key={w.id}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(w.address, w.memo ?? "")}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-1.5 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                on ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "hover:border-navy-300",
              )}
            >
              {on ? <Check className="size-4 text-emerald-600" /> : <Wallet className="size-4 text-muted-foreground" />}
              <span>
                <span className="font-medium">{w.label}</span>{" "}
                <span className="font-mono text-xs text-muted-foreground">{truncateMiddle(w.address, 6, 4)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
