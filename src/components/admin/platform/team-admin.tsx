"use client";

import { useMutation } from "convex/react";
import { MailPlus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Card, Empty, Facts, FormDialog, Loading, PageHeader, Tag } from "@/components/admin/money/shared";
import { fmtDateTime } from "@/lib/tx-format";

const REASON = { name: "reason", label: "Reason (audit log)", kind: "textarea" as const };

export function TeamAdmin() {
  const team = useAuthedQuery(api.adminTeam.list);
  const invite = useMutation(api.adminTeam.invite);
  const revokeInvite = useMutation(api.adminTeam.revokeInvite);
  const setActive = useMutation(api.adminTeam.setActive);
  const setIps = useMutation(api.adminTeam.setIpAllowlist);
  const link = useMutation(api.adminTeam.linkAccount);
  const unlink = useMutation(api.adminTeam.unlinkAccount);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin team"
        description="Everyone who can sign in to this console. Admin accounts are separate from user accounts."
        actions={
          <FormDialog
            trigger={
              <Button className="bg-emerald-600 text-white hover:bg-emerald-700">
                <MailPlus className="size-4" /> Invite admin
              </Button>
            }
            title="Invite an admin"
            description="They get a link, valid for 48 hours, to choose a username and password. Use a work address that has no EscrowShield user account."
            fields={[{ name: "email", label: "Email address", placeholder: "name@yourcompany.com" }, REASON]}
            submitLabel="Send invite"
            success="Invite sent"
            onSubmit={(v) => invite({ email: v.email!, reason: v.reason! })}
          />
        }
      />
      {team === undefined ? (
        <Loading rows={3} />
      ) : (
        <>
          {team.invites.length > 0 && (
            <Card title="Pending invites">
              <ul className="divide-y text-sm">
                {team.invites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="font-medium text-navy-900">{i.email}</span>
                    <span className="flex items-center gap-3 text-xs text-muted-foreground">
                      expires {fmtDateTime(i.expiresAt)}
                      <Button variant="ghost" size="sm" onClick={() => void revokeInvite({ id: i.id as Id<"authTokens"> }).then(() => toast.success("Invite revoked"))}>
                        Revoke
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {team.admins.length === 0 ? (
            <Card>
              <Empty>No admins.</Empty>
            </Card>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {team.admins.map((a) => (
                <Card
                  key={a.id}
                  title={
                    <span className="flex flex-wrap items-center gap-2">
                      <ShieldCheck className="size-4 text-emerald-600" />@{a.username}
                      {a.isMe && <Tag tone="info">You</Tag>}
                      <Tag tone={a.active ? "success" : "neutral"}>{a.active ? "Active" : "Deactivated"}</Tag>
                    </span>
                  }
                  description={a.email}
                  actions={
                    !a.isMe && (
                      <FormDialog
                        trigger={<Button variant="outline" size="sm">{a.active ? "Deactivate" : "Reactivate"}</Button>}
                        title={`${a.active ? "Deactivate" : "Reactivate"} @${a.username}`}
                        description={a.active ? "They're signed out of the console at once and can't sign in again until reactivated." : "They can sign in to the console again."}
                        tone={a.active ? "danger" : "default"}
                        fields={[REASON]}
                        submitLabel={a.active ? "Deactivate" : "Reactivate"}
                        success="Saved"
                        onSubmit={(v) => setActive({ id: a.id as Id<"admins">, active: !a.active, reason: v.reason! })}
                      />
                    )
                  }
                >
                  <Facts
                    items={[
                      ["Last sign-in", a.lastLoginAt ? `${fmtDateTime(a.lastLoginAt)}${a.lastLoginIp ? ` · ${a.lastLoginIp}` : ""}` : "Never"],
                      [
                        "IP allowlist",
                        <span key="ip" className="flex flex-wrap items-center gap-1.5">
                          {a.ipAllowlist.length ? a.ipAllowlist.map((ip) => <Tag key={ip}>{ip}</Tag>) : <span className="font-normal text-muted-foreground">Any IP</span>}
                          <FormDialog
                            trigger={<button type="button" className="text-xs font-medium text-emerald-700 hover:underline">Edit</button>}
                            title={`IP allowlist for @${a.username}`}
                            description="Sign-in is only allowed from these IP addresses. Leave empty to allow any IP. New-IP sign-ins always raise an alert."
                            fields={[{ name: "ips", label: "IP addresses", kind: "textarea", optional: true, defaultValue: a.ipAllowlist.join("\n"), hint: "One per line." }, REASON]}
                            submitLabel="Save"
                            success="Allowlist saved"
                            onSubmit={(v) => setIps({ id: a.id as Id<"admins">, ips: (v.ips ?? "").split(/[\s,]+/).filter(Boolean), reason: v.reason! })}
                          />
                        </span>,
                      ],
                      [
                        "Own user accounts",
                        <span key="l" className="flex flex-wrap items-center gap-1.5">
                          {a.linked.length ? (
                            a.linked.map((l) => (
                              <span key={l.id} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-medium">
                                @{l.username}
                                {!a.isMe && (
                                  <FormDialog
                                    trigger={
                                      <button type="button" aria-label={`Unlink @${l.username}`} className="text-muted-foreground hover:text-red-700">
                                        <X className="size-3" />
                                      </button>
                                    }
                                    title={`Unlink @${l.username}`}
                                    description="This admin will be able to act on that account's deals, KYC and tier again."
                                    tone="danger"
                                    fields={[REASON]}
                                    submitLabel="Unlink"
                                    success="Unlinked"
                                    onSubmit={(v) => unlink({ id: a.id as Id<"admins">, userId: l.id as Id<"users">, reason: v.reason! })}
                                  />
                                )}
                              </span>
                            ))
                          ) : (
                            <span className="font-normal text-muted-foreground">None</span>
                          )}
                          <FormDialog
                            trigger={<button type="button" className="text-xs font-medium text-emerald-700 hover:underline">Link</button>}
                            title={`Link a user account to @${a.username}`}
                            description="Linked accounts are this admin's own. They can't confirm payments, settle, review KYC or change the tier for them."
                            fields={[{ name: "account", label: "Username or email" }, REASON]}
                            submitLabel="Link account"
                            success="Account linked"
                            onSubmit={(v) => link({ id: a.id as Id<"admins">, account: v.account!, reason: v.reason! })}
                          />
                        </span>,
                      ],
                      ["Admin since", fmtDateTime(a.createdAt)],
                    ]}
                  />
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
