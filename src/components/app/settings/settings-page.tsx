"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bell, Gauge, Shield, User, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfileTab } from "./profile-tab";
import { SecurityTab } from "./security-tab";
import { NotificationsTab } from "./notifications-tab";
import { AccountTab } from "./account-tab";

const TABS: { key: string; label: string; icon: LucideIcon }[] = [
  { key: "profile", label: "Profile", icon: User },
  { key: "security", label: "Security", icon: Shield },
  { key: "notifications", label: "Notifications", icon: Bell },
  { key: "account", label: "Limits & account", icon: Gauge },
];

/** /app/settings (spec §5.8). The tab lives in ?tab= so other screens can link straight to one. */
export function SettingsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab")! : "profile";

  const select = (key: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("tab", key);
    next.delete("changed");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Settings</h1>
        <p className="mt-1 text-muted-foreground">Your profile, sign-in security and the emails you get.</p>
      </div>
      <div role="tablist" aria-label="Settings sections" className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto border-b px-4 lg:mx-0 lg:px-0">
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <button
              key={t.key}
              role="tab"
              id={`tab-${t.key}`}
              aria-selected={on}
              aria-controls={`panel-${t.key}`}
              onClick={() => select(t.key)}
              className={cn(
                "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                on ? "border-emerald-600 text-navy-900" : "border-transparent text-muted-foreground hover:text-navy-900",
              )}
            >
              <t.icon className="size-4" />
              {t.label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "profile" && <ProfileTab />}
        {tab === "security" && <SecurityTab justChanged={params.get("changed")} />}
        {tab === "notifications" && <NotificationsTab />}
        {tab === "account" && <AccountTab />}
      </div>
    </div>
  );
}
