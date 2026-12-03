"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "convex/react";
import { BadgeCheck, Bell, CheckCheck, LifeBuoy, ListChecks, Receipt, Scale, ShieldAlert, Timer, UserCog, type LucideIcon } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const KIND: Record<string, { icon: LucideIcon; tone: string }> = {
  payment_to_confirm: { icon: Receipt, tone: "bg-sky-50 text-sky-700" },
  release_queue: { icon: ListChecks, tone: "bg-emerald-50 text-emerald-700" },
  kyc_submitted: { icon: BadgeCheck, tone: "bg-navy-50 text-navy-700" },
  dispute_opened: { icon: Scale, tone: "bg-red-50 text-red-700" },
  dispute_overdue: { icon: Timer, tone: "bg-amber-50 text-amber-700" },
  risk_high: { icon: ShieldAlert, tone: "bg-red-50 text-red-700" },
  support_ticket: { icon: LifeBuoy, tone: "bg-sky-50 text-sky-700" },
  admin_new_ip: { icon: UserCog, tone: "bg-amber-50 text-amber-700" },
};

function ago(at: number) {
  const m = Math.floor((Date.now() - at) / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 1440)}d`;
}

/** Admin alerts (§11): new queue items, disputes, risk flags, sign-ins from new IPs. */
export function AlertsBell() {
  const feed = useAuthedQuery(api.adminAlerts.feed);
  const markAll = useMutation(api.adminAlerts.markAllRead);
  const [open, setOpen] = useState(false);
  const unread = feed?.unread ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className="relative rounded-md p-2 text-navy-800 hover:bg-muted"
        aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-semibold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold text-navy-900">Alerts</p>
          <button
            type="button"
            disabled={!unread}
            onClick={() => void markAll({})}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline disabled:text-muted-foreground disabled:no-underline"
          >
            <CheckCheck className="size-3.5" /> Mark all read
          </button>
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {!feed ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : feed.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
              <Bell className="size-6" />
              No alerts yet. New payments, disputes and risk flags show up here.
            </div>
          ) : (
            <ul className="divide-y">
              {feed.items.map((n) => {
                const k = KIND[n.kind] ?? { icon: Bell, tone: "bg-slate-100 text-slate-600" };
                return (
                  <li key={n.id}>
                    <Link
                      href={n.link ?? "/admin"}
                      onClick={() => setOpen(false)}
                      className={cn("flex gap-3 px-4 py-3 hover:bg-muted/50", !n.read && "bg-emerald-50/40")}
                    >
                      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", k.tone)}>
                        <k.icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex justify-between gap-2">
                          <span className={cn("truncate text-sm text-navy-900", !n.read ? "font-semibold" : "font-medium")}>{n.title}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{ago(n.at)}</span>
                        </span>
                        <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
