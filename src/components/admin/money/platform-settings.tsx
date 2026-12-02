"use client";

import { useMutation } from "convex/react";
import { OctagonPause, Wrench } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, FormDialog, Loading, PageHeader } from "./shared";

const SWITCHES = [
  {
    key: "kill.pauseNewDeals" as const,
    field: "pauseNewDeals" as const,
    icon: OctagonPause,
    title: "Pause new deals",
    on: "New deals can't be sent or accepted. Deals already in progress continue normally.",
    off: "Users can create, send and accept new deals.",
  },
  {
    key: "kill.maintenance" as const,
    field: "maintenance" as const,
    icon: Wrench,
    title: "Maintenance mode",
    on: "All deal actions are frozen: no new deals, payments, deliveries or acceptances. Admins can still work every queue.",
    off: "The platform is running normally.",
  },
];

export function PlatformSettings() {
  const kill = useAuthedQuery(api.adminSettings.kill);
  const setKill = useMutation(api.adminSettings.setKill);

  return (
    <div className="space-y-6">
      <PageHeader title="Platform settings" description="Emergency switches. Users see a banner while either is on. Every change is audited." />
      <Card title="Kill switch">
        {kill === undefined ? (
          <Loading rows={2} />
        ) : (
          <div className="divide-y">
            {SWITCHES.map((s) => {
              const on = kill[s.field];
              return (
                <div key={s.key} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex gap-3">
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", on ? "bg-red-100 text-red-700" : "bg-muted text-muted-foreground")}>
                      <s.icon className="size-5" />
                    </span>
                    <div>
                      <p className="font-medium text-navy-900">
                        {s.title}{" "}
                        <span className={cn("ml-1 rounded-full px-2 py-0.5 text-xs font-semibold", on ? "bg-red-600 text-white" : "bg-emerald-100 text-emerald-800")}>
                          {on ? "ON" : "Off"}
                        </span>
                      </p>
                      <p className="text-sm text-muted-foreground">{on ? s.on : s.off}</p>
                    </div>
                  </div>
                  <FormDialog
                    trigger={
                      <Button variant={on ? "outline" : "default"} className={on ? "" : "bg-red-600 text-white hover:bg-red-700"}>
                        {on ? "Turn off" : "Turn on"}
                      </Button>
                    }
                    title={`${on ? "Turn off" : "Turn on"}: ${s.title}`}
                    description={on ? s.off : s.on}
                    tone={on ? "default" : "danger"}
                    fields={[{ name: "reason", label: "Reason (audit log)", kind: "textarea" }]}
                    submitLabel={on ? "Turn off" : "Turn on"}
                    success={`${s.title} ${on ? "off" : "on"}`}
                    onSubmit={(v) => setKill({ key: s.key, value: !on, reason: v.reason! })}
                  />
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <p className="text-sm text-muted-foreground">Fees, timers, tiers and assets get their own screens in Milestone 7.</p>
    </div>
  );
}
