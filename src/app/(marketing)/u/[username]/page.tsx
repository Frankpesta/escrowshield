import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BadgeCheck, CalendarDays, CheckCircle2, Star } from "lucide-react";
import { PageSkeleton } from "@/components/marketing/page-skeleton";
import { Section } from "@/components/marketing/primitives";
import { getPublicProfile } from "@/lib/content";

export async function generateMetadata({ params }: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  return {
    title: `@${username} on EscrowShield`,
    // Profiles are for counterparties checking each other, not for search engines.
    robots: { index: false, follow: false },
  };
}

/** Public profile (§5 screen 9): reputation only, no private data. */
export default function ProfilePage(props: PageProps<"/u/[username]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfileContent params={props.params} />
    </Suspense>
  );
}

const fmt = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

async function ProfileContent({ params }: { params: PageProps<"/u/[username]">["params"] }) {
  const { username } = await params;
  const p = await getPublicProfile(decodeURIComponent(username));
  if (!p) notFound();
  return (
    <Section tone="surface">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="rounded-2xl border bg-white p-8">
          <div className="flex items-center gap-4">
            <span className="flex size-16 items-center justify-center rounded-full bg-navy-900 text-2xl font-bold text-white">
              {p.username.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <h1 className="text-2xl font-bold text-navy-900">{p.displayName ?? `@${p.username}`}</h1>
              {p.displayName && <p className="text-muted-foreground">@{p.username}</p>}
            </div>
          </div>
          {p.bio && <p className="mt-4 text-slate-700">{p.bio}</p>}
          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <Stat icon={BadgeCheck} label="Identity" value={p.verified ? "Verified by EscrowShield" : "Not verified yet"} />
            <Stat icon={CalendarDays} label="Member since" value={fmt(p.memberSince)} />
            <Stat icon={CheckCircle2} label="Completed deals" value={String(p.completedCount)} />
            <Stat icon={Star} label="Rating" value={p.ratingCount ? `${p.ratingAvg.toFixed(1)} / 5 from ${p.ratingCount}` : "No ratings yet"} />
          </dl>
        </div>
        <div className="rounded-2xl border bg-white p-8">
          <h2 className="text-lg font-semibold text-navy-900">Recent reviews</h2>
          {p.reviews.length === 0 ? (
            <p className="mt-2 text-muted-foreground">No reviews yet.</p>
          ) : (
            <ul className="mt-4 divide-y">
              {p.reviews.map((r, i) => (
                <li key={i} className="py-3">
                  <p className="text-sm">
                    <span className="text-amber-500">{"★".repeat(r.stars)}{"☆".repeat(5 - r.stars)}</span> · @{r.from} · {fmt(r.at)}
                  </p>
                  {r.comment && <p className="mt-1 text-slate-700">{r.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-center text-xs text-muted-foreground">
          Always trade through EscrowShield&apos;s dashboard. We never ask you to pay anywhere else.
        </p>
      </div>
    </Section>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Star; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-surface p-4">
      <Icon className="mt-0.5 size-5 text-emerald-700" />
      <div>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-medium text-navy-900">{value}</dd>
      </div>
    </div>
  );
}
