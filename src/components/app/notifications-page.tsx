"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useConvexAuth, useMutation, usePaginatedQuery } from "convex/react";
import {
  ArrowLeftRight,
  BadgeCheck,
  Banknote,
  Bell,
  CheckCheck,
  MessageSquare,
  PackageCheck,
  Scale,
  Settings,
  Wallet,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { groupForType } from "../../../convex/lib/notificationCatalogue";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const ICONS: Record<string, { icon: LucideIcon; tone: string }> = {
  terms: { icon: ArrowLeftRight, tone: "bg-sky-50 text-sky-700" },
  payment_reminders: { icon: Banknote, tone: "bg-amber-50 text-amber-700" },
  delivery: { icon: PackageCheck, tone: "bg-navy-50 text-navy-700" },
  accepted: { icon: PackageCheck, tone: "bg-emerald-50 text-emerald-700" },
  ended: { icon: XCircle, tone: "bg-slate-100 text-slate-600" },
  chat: { icon: MessageSquare, tone: "bg-sky-50 text-sky-700" },
  wallets: { icon: Wallet, tone: "bg-navy-50 text-navy-700" },
  tier: { icon: BadgeCheck, tone: "bg-emerald-50 text-emerald-700" },
  money: { icon: Banknote, tone: "bg-emerald-50 text-emerald-700" },
  disputes: { icon: Scale, tone: "bg-red-50 text-red-700" },
  account: { icon: BadgeCheck, tone: "bg-navy-50 text-navy-700" },
};
const FALLBACK = { icon: Bell, tone: "bg-slate-100 text-slate-600" };

/** "5 min ago", "Yesterday", "3 Dec". */
function when(at: number) {
  const diff = Date.now() - at;
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h ago`;
  if (diff < 2 * 86_400_000) return "Yesterday";
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Day headings: Today, Yesterday, then dates. */
function dayLabel(at: number) {
  const d = new Date(at);
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (at >= start) return "Today";
  if (at >= start - 86_400_000) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

/** /app/notifications — the in-app feed (spec §5, §11). */
export function NotificationsPage() {
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { results, status, loadMore } = usePaginatedQuery(
    api.notifications.list,
    isAuthenticated ? { unreadOnly } : "skip",
    { initialNumItems: 25 },
  );
  const markRead = useMutation(api.notifications.markRead);
  const markAll = useMutation(api.notifications.markAllRead);
  const hasUnread = results.some((n) => !n.read);

  const open = (n: (typeof results)[number]) => {
    if (!n.read) void markRead({ id: n.id as Id<"notifications"> });
    if (n.link) router.push(n.link);
  };

  const days = results.map((n) => dayLabel(n.at));
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Notifications</h1>
          <p className="mt-1 text-muted-foreground">Updates on your deals, payments and account.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/app/settings?tab=notifications">
              <Settings className="size-4" /> Email preferences
            </Link>
          </Button>
          <Button variant="outline" size="sm" disabled={!hasUnread} onClick={() => void markAll({})}>
            <CheckCheck className="size-4" /> Mark all read
          </Button>
        </div>
      </div>

      <div role="tablist" aria-label="Filter" className="inline-flex rounded-lg border bg-white p-1 text-sm">
        {[
          { v: false, label: "All" },
          { v: true, label: "Unread" },
        ].map((t) => (
          <button
            key={t.label}
            role="tab"
            aria-selected={unreadOnly === t.v}
            onClick={() => setUnreadOnly(t.v)}
            className={cn(
              "rounded-md px-4 py-1.5 font-medium transition-colors",
              unreadOnly === t.v ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border bg-white">
        {status === "LoadingFirstPage" ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-4 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <Bell className="size-6" />
            </span>
            <p className="font-medium text-navy-900">{unreadOnly ? "You're all caught up" : "No notifications yet"}</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {unreadOnly
                ? "Everything has been read. New updates on your deals will appear here."
                : "When something happens on one of your deals, such as a payment being confirmed or a message arriving, you'll see it here."}
            </p>
          </div>
        ) : (
          <ul>
            {results.map((n, i) => {
              const g = groupForType(n.type);
              const { icon: Icon, tone } = (g && ICONS[g.key]) || FALLBACK;
              const heading = i === 0 || days[i] !== days[i - 1] ? days[i] : null;
              return (
                <li key={n.id}>
                  {heading && (
                    <p className="border-b bg-muted/40 px-5 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{heading}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => open(n)}
                    className={cn(
                      "flex w-full items-start gap-3 border-b px-5 py-4 text-left transition-colors last:border-b-0 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
                      !n.read && "bg-emerald-50/40",
                    )}
                  >
                    <span className={cn("mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full", tone)}>
                      <Icon className="size-4.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-3">
                        <span className={cn("text-sm text-navy-900", !n.read ? "font-semibold" : "font-medium")}>{n.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{when(n.at)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{n.body}</span>
                    </span>
                    {!n.read && <span aria-label="Unread" className="mt-2 size-2 shrink-0 rounded-full bg-emerald-500" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {status === "CanLoadMore" && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => loadMore(25)}>
            Load older notifications
          </Button>
        </div>
      )}
      {status === "LoadingMore" && <p className="text-center text-sm text-muted-foreground">Loading…</p>}
    </div>
  );
}
