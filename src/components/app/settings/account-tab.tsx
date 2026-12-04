"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "convex/react";
import { ArrowRight, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/auth/form-bits";
import { errorMessage } from "@/lib/convex-error";
import { beginSignOut } from "@/components/providers/convex-auth-provider";
import { Section } from "./section";

function CloseAccount({ username }: { username: string }) {
  const check = useAuthedQuery(api.account.closeCheck);
  const close = useMutation(api.account.close);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await close({ confirm });
      // The session is gone: stop live queries, clear the cookie and leave.
      beginSignOut("user");
      await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload drops the closed session
      window.location.assign("/?closed=1");
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <Section title="Close account" className="border-red-200">
      {!check ? (
        <Skeleton className="h-16 w-full" />
      ) : !check.canClose && check.openCount === 0 && check.hasBalance ? (
        <p className="text-sm text-muted-foreground">
          You still have money in your EscrowShield balance.{" "}
          <Link href="/app/balance" className="font-medium text-emerald-700 hover:underline">
            Withdraw it
          </Link>{" "}
          first; you can close your account once it&apos;s empty and no withdrawal is waiting.
        </p>
      ) : !check.canClose ? (
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            You can close your account once none of your deals are in progress. You have {check.openCount} {check.openCount === 1 ? "deal" : "deals"} to finish or cancel:
          </p>
          <ul className="space-y-1">
            {check.openDeals.map((d) => (
              <li key={d.id}>
                <Link href={`/app/transactions/${d.id}`} className="font-medium text-emerald-700 hover:underline">
                  {d.ref} · {d.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-sm text-muted-foreground">
            Your profile, username, photo and payout wallets are removed and you&apos;re signed out everywhere. We keep identity and completed deal records for as long as the law requires.
          </p>
          <Dialog
            open={open}
            onOpenChange={(v) => {
              setOpen(v);
              setConfirm("");
              setError(null);
            }}
          >
            <DialogTrigger asChild>
              <Button variant="outline" className="shrink-0 border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800">
                Close my account
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <form onSubmit={submit} className="space-y-5" noValidate>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <TriangleAlert className="size-5 text-red-600" /> Close your account?
                  </DialogTitle>
                  <DialogDescription>This can&apos;t be undone. To use EscrowShield again you&apos;d need a new account and a new identity check.</DialogDescription>
                </DialogHeader>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-username">
                    Type <span className="font-mono font-semibold">{username}</span> to confirm
                  </Label>
                  <Input id="confirm-username" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" spellCheck={false} className="h-11" />
                </div>
                <FormError message={error} />
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                    Keep my account
                  </Button>
                  <Button type="submit" disabled={pending || confirm.trim().toLowerCase() !== username} className="bg-red-600 text-white hover:bg-red-700">
                    {pending && <Loader2 className="size-4 animate-spin" />} Close account
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </Section>
  );
}

export function AccountTab() {
  const me = useAuthedQuery(api.users.me);
  if (!me) return <Skeleton className="h-64 w-full rounded-2xl" />;
  const verified = me.kycStatus === "approved";
  return (
    <div className="space-y-6">
      <Section title="Account tier and limits">
        <Link href={verified ? "/app/limits" : "/app/verification"} className="group flex items-center gap-4 rounded-xl border p-4 transition-colors hover:bg-muted/40">
          <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${verified ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
            <ShieldCheck className="size-5" />
          </span>
          <div className="flex-1">
            <p className="font-medium text-navy-900">{verified ? `Tier ${me.tier} account` : "Identity not verified"}</p>
            <p className="text-sm text-muted-foreground">
              {verified ? "See your per-deal, held and monthly limits, and how to raise them." : "Verify your identity to unlock deals and see your limits."}
            </p>
          </div>
          <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </Link>
      </Section>
      <CloseAccount username={me.username} />
    </div>
  );
}
