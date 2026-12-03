"use client";

import { useMutation } from "convex/react";
import { BellRing, Megaphone, OctagonPause, Wrench } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, Facts, FormDialog, Loading, PageHeader, Tag } from "./shared";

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

const REASON = { name: "reason", label: "Reason (audit log)", kind: "textarea" as const };
const num = (s: string | undefined) => Number((s ?? "").replace(/[,\s$%]/g, ""));
const whole = (n: number) => n.toLocaleString("en-US");

function KillSwitch() {
  const kill = useAuthedQuery(api.adminSettings.kill);
  const setKill = useMutation(api.adminSettings.setKill);
  return (
    <Card title="Kill switch" description="Emergency switches. Users see a banner while either is on.">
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
                  fields={[REASON]}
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
  );
}

type All = NonNullable<ReturnType<typeof useAuthedQuery<typeof api.adminSettings.all>>>;

function DealRules({ s }: { s: All }) {
  const update = useMutation(api.adminSettings.update);
  return (
    <Card
      title="Deal timers and payments"
      description="Apply to new deals and new payment windows. Deals already running keep their deadlines."
      actions={
        <FormDialog
          trigger={<Button variant="outline">Edit</Button>}
          title="Deal timers and payments"
          fields={[
            { name: "inviteDays", label: "Invite expiry (days)", defaultValue: String(s.inviteDays), inputMode: "decimal", hint: "1–30. Unanswered invites and counter-offers expire after this." },
            { name: "paymentWindowHours", label: "Payment window (hours)", defaultValue: String(s.paymentWindowHours), inputMode: "decimal", hint: "1–168. Time the buyer has to pay once terms lock." },
            { name: "overpay", label: "Overpay tolerance (%)", defaultValue: String(s.overpayTolerancePct), inputMode: "decimal", hint: "0–5. Overpayments above this are refunded to the buyer." },
            REASON,
          ]}
          submitLabel="Save"
          success="Settings saved"
          onSubmit={async (v) => {
            const changes = [
              ["timers.inviteDays", num(v.inviteDays), s.inviteDays],
              ["timers.paymentWindowHours", num(v.paymentWindowHours), s.paymentWindowHours],
              ["payments.overpayTolerancePct", num(v.overpay), s.overpayTolerancePct],
            ] as const;
            for (const [key, value, before] of changes) {
              if (value !== before) await update({ key, value, reason: v.reason! });
            }
          }}
        />
      }
    >
      <Facts
        items={[
          ["Invite expiry", `${s.inviteDays} days`],
          ["Payment window", `${s.paymentWindowHours} hours`],
          ["Overpay tolerance", `${s.overpayTolerancePct}%`],
          ["Price quote", "15 minutes (fixed)"],
        ]}
      />
    </Card>
  );
}

function TierLimits({ s }: { s: All }) {
  const update = useMutation(api.adminSettings.update);
  return (
    <Card title="Account tier limits" description="USD limits per account tier. Tier 4 limits are set per user in Users.">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs tracking-wide text-muted-foreground uppercase">
              <th className="py-2 pr-4 font-medium">Tier</th>
              <th className="py-2 pr-4 text-right font-medium">Per deal</th>
              <th className="py-2 pr-4 text-right font-medium">Held at once</th>
              <th className="py-2 pr-4 text-right font-medium">30-day volume</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3].map((tier) => {
              const l = s.tierLimits[tier];
              return (
                <tr key={tier} className="border-b last:border-0">
                  <td className="py-3 pr-4 font-medium text-navy-900">Tier {tier}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">${whole(l.perTx)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">${whole(l.held)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">${whole(l.monthly)}</td>
                  <td className="py-3 text-right">
                    <FormDialog
                      trigger={
                        <Button variant="ghost" size="sm">
                          Edit
                        </Button>
                      }
                      title={`Tier ${tier} limits (USD)`}
                      description="Whole dollars. Each limit must be at least the one before it, and at least the lower tier's."
                      fields={[
                        { name: "perTx", label: "Per deal", defaultValue: String(l.perTx), inputMode: "decimal" },
                        { name: "held", label: "Held at once", defaultValue: String(l.held), inputMode: "decimal" },
                        { name: "monthly", label: "30-day volume", defaultValue: String(l.monthly), inputMode: "decimal" },
                        REASON,
                      ]}
                      submitLabel="Save limits"
                      success={`Tier ${tier} limits saved`}
                      onSubmit={(v) =>
                        update({
                          key: "tiers.limits",
                          value: { ...s.tierLimits, [tier]: { perTx: num(v.perTx), held: num(v.held), monthly: num(v.monthly) } },
                          reason: v.reason!,
                        })
                      }
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function SiteBannerCard({ s }: { s: All }) {
  const update = useMutation(api.adminSettings.update);
  const b = s.banner;
  return (
    <Card
      title="Site banner"
      description="A short notice at the top of the website and the dashboard, e.g. planned maintenance."
      actions={
        <div className="flex gap-2">
          {b && (
            <FormDialog
              trigger={<Button variant="outline">Remove</Button>}
              title="Remove the site banner"
              fields={[REASON]}
              submitLabel="Remove"
              success="Banner removed"
              onSubmit={(v) => update({ key: "site.banner", value: null, reason: v.reason! })}
            />
          )}
          <FormDialog
            trigger={<Button variant="outline">{b ? "Edit" : "Add banner"}</Button>}
            title="Site banner"
            fields={[
              { name: "text", label: "Text", kind: "textarea", defaultValue: b?.text ?? "", hint: "5–200 characters." },
              {
                name: "tone",
                label: "Style",
                kind: "choice",
                defaultValue: b?.tone ?? "info",
                options: [
                  { value: "info", label: "Information" },
                  { value: "warning", label: "Warning" },
                ],
              },
              REASON,
            ]}
            submitLabel="Publish banner"
            success="Banner published"
            onSubmit={(v) => update({ key: "site.banner", value: { text: v.text, tone: v.tone }, reason: v.reason! })}
          />
        </div>
      }
    >
      {b ? (
        <div className={cn("flex items-start gap-3 rounded-lg px-4 py-3 text-sm", b.tone === "warning" ? "bg-amber-50 text-amber-900" : "bg-sky-50 text-sky-900")}>
          <Megaphone className="mt-0.5 size-4 shrink-0" />
          <p>{b.text}</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No banner is showing.</p>
      )}
    </Card>
  );
}

function AlertsCard() {
  const a = useAuthedQuery(api.adminAlerts.settings);
  const save = useMutation(api.adminAlerts.setSettings);
  return (
    <Card
      title="Admin alerts"
      description="New payments to confirm, deals ready to release, KYC submissions, disputes, high-risk flags, support requests and admin sign-ins from new IPs."
      actions={
        a && (
          <FormDialog
            trigger={<Button variant="outline">Edit</Button>}
            title="Admin alerts"
            description="Alerts always appear under the bell in the console. These settings control email."
            fields={[
              {
                name: "emails",
                label: "Alert email addresses",
                kind: "textarea",
                optional: true,
                defaultValue: a.adminEmails.join("\n"),
                placeholder: "ops@yourcompany.com",
                hint: "One per line. Leave empty to email every active admin.",
              },
              {
                name: "instant",
                label: "Instant alert emails",
                kind: "choice",
                defaultValue: a.instantEmail ? "on" : "off",
                options: [
                  { value: "on", label: "On" },
                  { value: "off", label: "Off (digest only)" },
                ],
              },
              {
                name: "digest",
                label: "Daily digest at 07:00 UTC",
                kind: "choice",
                defaultValue: a.dailyDigest ? "on" : "off",
                options: [
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ],
              },
            ]}
            submitLabel="Save"
            success="Alert settings saved"
            onSubmit={(v) =>
              save({
                adminEmails: (v.emails ?? "").split(/[\s,;]+/).filter(Boolean),
                instantEmail: v.instant === "on",
                dailyDigest: v.digest === "on",
              })
            }
          />
        )
      }
    >
      {!a ? (
        <Loading rows={2} />
      ) : (
        <div className="flex gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <BellRing className="size-5" />
          </span>
          <div className="min-w-0 space-y-2 text-sm">
            <div className="flex flex-wrap gap-2">
              <Tag tone={a.instantEmail ? "success" : "neutral"}>Instant emails {a.instantEmail ? "on" : "off"}</Tag>
              <Tag tone={a.dailyDigest ? "success" : "neutral"}>Daily digest {a.dailyDigest ? "on" : "off"}</Tag>
            </div>
            <p className="text-muted-foreground">
              Emails go to{" "}
              {a.effectiveRecipients.length ? (
                <span className="font-medium break-all text-navy-900">{a.effectiveRecipients.join(", ")}</span>
              ) : (
                "nobody yet"
              )}
              {a.adminEmails.length === 0 && " (every active admin)"}.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}

export function PlatformSettings() {
  const s = useAuthedQuery(api.adminSettings.all);
  return (
    <div className="space-y-6">
      <PageHeader title="Platform settings" description="Every change is recorded in the audit log with its reason." />
      <KillSwitch />
      {s === undefined ? (
        <Card>
          <Loading rows={4} />
        </Card>
      ) : (
        <>
          <DealRules s={s} />
          <TierLimits s={s} />
          <SiteBannerCard s={s} />
        </>
      )}
      <AlertsCard />
      <p className="text-sm text-muted-foreground">Fees and crypto assets have their own screens under Platform.</p>
    </div>
  );
}
