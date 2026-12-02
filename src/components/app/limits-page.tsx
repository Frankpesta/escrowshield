"use client";

import Link from "next/link";
import { CheckCircle2, Circle, ShieldCheck } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const usd = (dollars: number) => `$${Math.round(dollars).toLocaleString("en-US")}`;

/** /app/limits — tier, limits, current usage and the path to the next tier. */
export function LimitsPage() {
  const m = useAuthedQuery(api.tiers.mine);
  if (m === undefined) return <Skeleton className="h-96 w-full rounded-2xl" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Account limits</h1>
        <p className="mt-1 text-muted-foreground">Limits are in US dollars and grow automatically with your completed deals. A deal must fit both parties&apos; limits.</p>
      </div>

      {!m.limits ? (
        <section className="rounded-2xl border bg-white p-6">
          <p className="font-medium text-navy-900">Verify your identity to get Tier 1 limits.</p>
          <Link href="/app/verification" className="mt-2 inline-block text-sm font-medium text-emerald-700 hover:underline">
            Start verification
          </Link>
        </section>
      ) : (
        <>
          <section className="rounded-2xl border bg-white p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <ShieldCheck className="size-6" />
              </span>
              <div>
                <p className="text-sm text-muted-foreground">Your account</p>
                <p className="font-heading text-xl font-semibold text-navy-900">
                  Tier {m.tier} · {m.name}
                </p>
              </div>
            </div>
            <div className="mt-6 grid gap-6 md:grid-cols-3">
              <Limit label="Per deal" limit={m.limits.perTx} />
              <Limit label="Held in escrow at once" limit={m.limits.held} used={m.usage.heldUsdCents / 100} />
              <Limit label="Last 30 days" limit={m.limits.monthly} used={m.usage.monthlyUsdCents / 100} />
            </div>
          </section>

          {m.next && (
            <section className="rounded-2xl border bg-white p-6">
              <h2 className="font-semibold text-navy-900">
                Reach Tier {m.next.tier} ({m.next.name})
              </h2>
              <p className="text-sm text-muted-foreground">It happens automatically once you meet all of these.</p>
              <ul className="mt-4 space-y-2.5">
                {m.next.needs.map((n) => (
                  <li key={n.label} className="flex items-center gap-2.5 text-sm">
                    {n.done ? <CheckCircle2 className="size-5 text-emerald-600" aria-label="Done" /> : <Circle className="size-5 text-muted-foreground" aria-label="Not yet" />}
                    <span className={cn(n.done ? "text-navy-900" : "text-slate-700")}>{n.label}</span>
                    {n.progress && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{n.progress}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="text-sm text-muted-foreground">
            Need higher limits for a business? <Link href="/contact" className="font-medium text-emerald-700 hover:underline">Contact us</Link> and our team will review your account.
          </p>
        </>
      )}
    </div>
  );
}

/** Meter: the fill carries usage, the track is a lighter step of the same hue. */
function Limit({ label, limit, used }: { label: string; limit: number; used?: number }) {
  const pct = used === undefined ? null : Math.min(100, (used / limit) * 100);
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-2xl font-semibold text-navy-900">{usd(limit)}</p>
      {pct !== null && (
        <>
          <div className="mt-2 h-2 rounded-full bg-emerald-100" role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-label={`${label}: ${usd(used!)} of ${usd(limit)} used`}>
            <div className={cn("h-2 rounded-full", pct >= 90 ? "bg-red-600" : pct >= 70 ? "bg-amber-500" : "bg-emerald-600")} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {usd(used!)} used · {usd(Math.max(0, limit - used!))} left
          </p>
        </>
      )}
    </div>
  );
}
