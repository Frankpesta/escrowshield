"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { BadgeCheck, Loader2, ShieldCheck, Star } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { CATEGORY_LABELS } from "../../../../convex/lib/txRules";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/auth/form-bits";
import { errorMessage } from "@/lib/convex-error";
import { formatUsdCents } from "@/lib/format";
import { fmtDate, FEE_PAYER_LABEL } from "@/lib/tx-format";
import { Countdown } from "./bits";

export function InviteLanding() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const data = useAuthedQuery(api.invites.preview, { token });
  const claim = useMutation(api.invites.claim);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const joinedTx = data && (data.state === "own" || data.state === "joined") ? data.txId : null;
  useEffect(() => {
    if (joinedTx) router.replace(`/app/transactions/${joinedTx}`);
  }, [joinedTx, router]);

  if (data === undefined) return <Skeleton className="mx-auto h-96 max-w-2xl rounded-2xl" />;
  if (data.state === "own" || data.state === "joined") return null;
  if (data.state !== "open") {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border bg-white p-8 text-center">
        <h1 className="text-xl font-semibold text-navy-900">{data.state === "taken" ? "Someone has already joined this deal" : "This invite isn't valid"}</h1>
        <p className="mt-2 text-muted-foreground">The link may have expired, been replaced, or the deal may be closed. Ask the sender for a new link.</p>
        <Button asChild className="mt-6">
          <Link href="/app">Go to your dashboard</Link>
        </Button>
      </section>
    );
  }
  const deal = data.deal;
  async function join() {
    setBusy(true);
    setError(null);
    try {
      const { txId } = await claim({ token });
      router.push(`/app/transactions/${txId}`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto max-w-2xl rounded-2xl border bg-white p-6 lg:p-8">
      <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">Escrow invite · {deal.ref}</p>
      <h1 className="mt-2 text-2xl font-bold text-navy-900">{deal.title}</h1>
      <p className="mt-1 text-muted-foreground">
        @{deal.from?.username} invited you to be the <strong className="text-navy-900">{deal.yourRole}</strong>.
      </p>
      <dl className="mt-6 grid gap-4 rounded-xl bg-surface p-5 text-sm sm:grid-cols-2">
        <Item k="Price" v={formatUsdCents(deal.priceUsdCents)} />
        <Item k="Paid in" v={deal.asset} />
        <Item k="Category" v={CATEGORY_LABELS[deal.category]} />
        <Item k="Escrow fee" v={FEE_PAYER_LABEL[deal.feePayer]} />
        <Item k="Delivery" v={`${deal.deliveryWindowDays} days after payment`} />
        {deal.expiresAt && <Item k="Invite expires in" v={<Countdown to={deal.expiresAt} />} />}
      </dl>
      <p className="mt-4 text-sm font-medium text-navy-900">Description</p>
      <p className="mt-1 text-sm whitespace-pre-wrap text-slate-700">{deal.description}</p>
      {deal.from && (
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border p-4 text-sm text-muted-foreground">
          <Link href={`/u/${deal.from.username}`} className="font-medium text-emerald-700 hover:underline">
            @{deal.from.username}
          </Link>
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <BadgeCheck className="size-4" /> Verified
          </span>
          <span>Member since {fmtDate(deal.from.memberSince)}</span>
          <span>{deal.from.completedCount} completed deals</span>
          <span className="inline-flex items-center gap-1">
            <Star className="size-3.5 fill-amber-400 text-amber-400" /> {deal.from.ratingCount ? deal.from.ratingAvg.toFixed(1) : "No ratings"}
          </span>
        </div>
      )}
      <div className="mt-6 flex items-start gap-2 rounded-lg bg-navy-50 p-3 text-sm text-navy-800">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        <p>Opening the deal doesn&apos;t commit you to anything. You can review it, propose changes, or decline.</p>
      </div>
      {data.emailMismatch && <FormError message="This invite was sent to a different email address. Sign in with the invited account to open it." />}
      <FormError message={error} />
      <div className="mt-6 flex flex-wrap gap-3">
        {data.kycApproved ? (
          <Button size="lg" onClick={join} disabled={busy || data.emailMismatch}>
            {busy && <Loader2 className="size-4 animate-spin" />} Open the deal
          </Button>
        ) : (
          <>
            <Button asChild size="lg">
              <Link href="/app/verification">Verify your identity to continue</Link>
            </Button>
            <p className="self-center text-sm text-muted-foreground">Come back to this link once you&apos;re verified.</p>
          </>
        )}
      </div>
    </section>
  );
}

function Item({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="mt-0.5 font-medium text-navy-900">{v}</dd>
    </div>
  );
}
