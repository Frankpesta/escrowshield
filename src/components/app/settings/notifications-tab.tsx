"use client";

import { useMutation } from "convex/react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/convex-error";
import { Section } from "./section";

/** Email preferences (§11). In-app notifications are always on. */
export function NotificationsTab() {
  const prefs = useAuthedQuery(api.notifications.prefs);
  const setPref = useMutation(api.notifications.setPref).withOptimisticUpdate((store, { key, email }) => {
    const cur = store.getQuery(api.notifications.prefs, {});
    if (cur) store.setQuery(api.notifications.prefs, {}, cur.map((p) => (p.key === key ? { ...p, email } : p)));
  });

  if (!prefs) return <Skeleton className="h-96 w-full rounded-2xl" />;
  const optional = prefs.filter((p) => p.canDisable);
  const locked = prefs.filter((p) => !p.canDisable);

  const toggle = (key: string, email: boolean) =>
    setPref({ key, email }).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="space-y-6">
      <Section title="Email notifications" description="Everything also appears in your notification feed, whatever you choose here.">
        <ul className="divide-y">
          {optional.map((p) => (
            <li key={p.key} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
              <div>
                <label htmlFor={`pref-${p.key}`} className="font-medium text-navy-900">
                  {p.label}
                </label>
                <p className="text-sm text-muted-foreground">{p.description}</p>
              </div>
              <Switch id={`pref-${p.key}`} checked={p.email} onCheckedChange={(v) => void toggle(p.key, v)} />
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Always sent" description="These protect your money and your account, so they can't be turned off.">
        <ul className="divide-y">
          {locked.map((p) => (
            <li key={p.key} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
              <div>
                <p className="font-medium text-navy-900">{p.label}</p>
                <p className="text-sm text-muted-foreground">{p.description}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <Lock className="size-3" /> Always on
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
