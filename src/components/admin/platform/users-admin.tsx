"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { ArrowLeft, ChevronRight, Search } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/app/tx/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, Empty, Facts, FormDialog, Loading, PageHeader, Tag, usd } from "@/components/admin/money/shared";
import { assetShort, fmtDate, fmtDateTime } from "@/lib/tx-format";
import { countryName } from "@/lib/countries";

type Status = "active" | "suspended" | "banned";
type Kyc = "none" | "pending" | "approved" | "rejected";

const STATUS_TONE = { active: "success", suspended: "warning", banned: "danger" } as const;
const KYC_TONE = { none: "neutral", pending: "info", approved: "success", rejected: "danger" } as const;
const KYC_LABEL: Record<Kyc, string> = { none: "Not started", pending: "In review", approved: "Verified", rejected: "Rejected" };

export function UsersList() {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [kyc, setKyc] = useState<Kyc | "">("");
  const [limit, setLimit] = useState(50);
  useEffect(() => {
    const id = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(id);
  }, [input]);
  const rows = useAuthedQuery(api.adminUsers.list, { search: search || undefined, status: status || undefined, kycStatus: kyc || undefined, limit });
  const counts = useAuthedQuery(api.adminUsers.counts);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description={
          counts ? `${counts.active.toLocaleString()} active · ${counts.suspended} suspended · ${counts.banned} banned` : "Everyone with a user account."
        }
      />
      <div className="flex flex-col gap-3 rounded-xl border bg-white p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Email, @username or name"
            aria-label="Search users"
            className="h-10 w-full rounded-lg border bg-surface pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
        <select aria-label="Account status" value={status} onChange={(e) => setStatus(e.target.value as Status | "")} className="h-10 rounded-lg border bg-white px-3 text-sm">
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="banned">Banned</option>
        </select>
        <select aria-label="Identity" value={kyc} onChange={(e) => setKyc(e.target.value as Kyc | "")} className="h-10 rounded-lg border bg-white px-3 text-sm">
          <option value="">Any identity status</option>
          {(Object.keys(KYC_LABEL) as Kyc[]).map((k) => (
            <option key={k} value={k}>
              {KYC_LABEL[k]}
            </option>
          ))}
        </select>
      </div>
      <Card className="overflow-hidden [&>div]:p-0">
        {rows === undefined ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <Empty>No users match.</Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Identity</TableHead>
                <TableHead className="hidden md:table-cell">Tier</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Completed</TableHead>
                <TableHead className="hidden lg:table-cell">Joined</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((u) => (
                <TableRow key={u.id} className="relative">
                  <TableCell>
                    <Link href={`/admin/users/view?id=${u.id}`} className="font-medium text-navy-900 after:absolute after:inset-0">
                      @{u.username}
                    </Link>
                    <div className="max-w-[16rem] truncate text-xs text-muted-foreground">{u.email}</div>
                  </TableCell>
                  <TableCell>{u.closed ? <Tag>Closed</Tag> : <Tag tone={STATUS_TONE[u.status]}>{u.status}</Tag>}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Tag tone={KYC_TONE[u.kycStatus]}>{KYC_LABEL[u.kycStatus]}</Tag>
                  </TableCell>
                  <TableCell className="hidden text-sm md:table-cell">{u.tier || "—"}</TableCell>
                  <TableCell className="hidden text-right text-sm tabular-nums lg:table-cell">{u.completedCount}</TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{fmtDate(u.createdAt)}</TableCell>
                  <TableCell>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {rows && rows.length >= limit && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => setLimit((l) => l + 50)}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}

const EVENT_LABEL: Record<string, string> = {
  login: "Signed in",
  logout: "Signed out",
  failed_login: "Failed sign-in",
  locked: "Locked out",
  password_change: "Password changed",
  password_reset: "Password reset",
};

export function UserDetail() {
  const id = useSearchParams().get("id") as Id<"users"> | null;
  const u = useAuthedQuery(api.adminUsers.get, id ? { id } : "skip");
  const setStatus = useMutation(api.adminUsers.setStatus);
  const signOut = useMutation(api.adminUsers.signOutEverywhere);
  const adjustBalance = useMutation(api.adminUsers.adjustBalance);

  if (!id) return <Empty>No user selected.</Empty>;
  if (u === undefined) return <Loading rows={6} />;
  if (u === null) return <Empty>User not found.</Empty>;

  const statusAction = (to: Status, label: string, tone: "default" | "danger", copy: string) => (
    <FormDialog
      trigger={
        <Button variant="outline" className={tone === "danger" ? "border-red-300 text-red-700 hover:bg-red-50" : ""}>
          {label}
        </Button>
      }
      title={`${label}: @${u.username}`}
      description={copy}
      tone={tone}
      fields={[{ name: "reason", label: "Reason (audit log)", kind: "textarea" }]}
      submitLabel={label}
      success={`@${u.username}: ${to}`}
      onSubmit={(v) => setStatus({ id, status: to, reason: v.reason! })}
    />
  );

  return (
    <div className="space-y-6">
      <Link href="/admin/users" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-navy-900">
        <ArrowLeft className="size-4" /> Users
      </Link>
      <PageHeader
        title={`@${u.username}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {u.email} {u.closed ? <Tag>Closed by user</Tag> : <Tag tone={STATUS_TONE[u.status]}>{u.status}</Tag>}
            <Tag tone={KYC_TONE[u.kycStatus]}>{KYC_LABEL[u.kycStatus]}</Tag>
          </span>
        }
        actions={
          !u.closed && (
            <>
              <FormDialog
                trigger={<Button variant="outline">Sign out everywhere</Button>}
                title={`Sign @${u.username} out everywhere`}
                description="Ends every session. They can sign in again with their password."
                fields={[{ name: "reason", label: "Reason (audit log)", kind: "textarea" }]}
                submitLabel="Sign out"
                success="Signed out"
                onSubmit={(v) => signOut({ id, reason: v.reason! })}
              />
              {u.status === "active" && statusAction("suspended", "Suspend", "danger", "They're signed out and can't sign in until reactivated. Deals in progress stay in escrow; you settle them from the queues.")}
              {u.status !== "active" && statusAction("active", "Reactivate", "default", "They can sign in and trade again.")}
              {u.status !== "banned" && statusAction("banned", "Ban", "danger", "Permanently closes the account. They're signed out and can't sign in again.")}
            </>
          )
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card title={`Deals (${u.dealCount})`} description={u.openDeals ? `${u.openDeals} in progress` : undefined} className="[&>div]:p-0">
            {u.deals.length === 0 ? (
              <Empty>No deals yet.</Empty>
            ) : (
              <Table>
                <TableBody>
                  {u.deals.map((d) => (
                    <TableRow key={d.id} className="relative">
                      <TableCell>
                        <Link href={`/admin/transactions/view?id=${d.id}`} className="font-medium text-navy-900 after:absolute after:inset-0">
                          {d.ref}
                        </Link>
                        <div className="max-w-[18rem] truncate text-xs text-muted-foreground">
                          {d.role} · {d.title}
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusPill status={d.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{usd(d.priceUsdCents)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>

          <Card title="Admin history" description="Status and identity actions on this account.">
            {u.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">No admin actions yet.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {u.history.map((h) => (
                  <li key={h.id} className="flex justify-between gap-4">
                    <div>
                      <p className="font-medium text-navy-900">{h.action}</p>
                      <p className="text-muted-foreground">
                        by @{h.by}
                        {h.reason ? ` · “${h.reason}”` : ""}
                      </p>
                    </div>
                    <time className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(h.at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Sign-in activity">
            {u.logins.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sign-ins recorded.</p>
            ) : (
              <ul className="divide-y text-sm">
                {u.logins.map((l) => (
                  <li key={l.id} className="flex justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className={l.event === "failed_login" || l.event === "locked" ? "text-amber-800" : "text-navy-900"}>{EVENT_LABEL[l.event] ?? l.event}</span>
                    <span className="font-mono text-xs text-muted-foreground">{l.ip ?? "—"}</span>
                    <time className="text-xs text-muted-foreground">{fmtDateTime(l.at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Account">
            <Facts
              items={[
                ["Display name", u.displayName],
                ["Country", u.country ? countryName(u.country) : null],
                ["Joined", fmtDate(u.createdAt)],
                ["Email verified", u.emailVerified ? "Yes" : "No"],
                ["Completed deals", u.completedCount],
                ["Disputes lost", u.disputesLost],
                ["Rating", u.ratingCount ? `${u.ratingAvg.toFixed(1)} (${u.ratingCount})` : null],
              ]}
            />
          </Card>
          <Card title="Identity verification">
            {u.kyc.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing submitted.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {u.kyc.map((k) => (
                  <li key={k.id} className="flex items-center justify-between gap-2">
                    <Link href={`/admin/kyc/review?id=${k.id}`} className="font-medium text-emerald-700 hover:underline">
                      {k.legalName}
                    </Link>
                    <span className="flex items-center gap-2">
                      <Tag tone={KYC_TONE[k.status]}>{KYC_LABEL[k.status]}</Tag>
                      <span className="text-xs text-muted-foreground">{fmtDate(k.submittedAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Balances" description="Available to withdraw. Pending is locked by requested withdrawals.">
            {u.balances.length === 0 ? (
              <p className="text-sm text-muted-foreground">No assets set up.</p>
            ) : (
              <ul className="divide-y text-sm">
                {u.balances.map((b) => (
                  <li key={b.assetKey} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className={b.hasFunds ? "font-mono font-semibold text-navy-900" : "font-mono text-muted-foreground"}>
                        {b.available} {b.symbol}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {b.network}
                        {b.pending !== "0" ? ` · ${b.pending} pending` : ""}
                      </p>
                    </div>
                    {!u.closed && (
                      <FormDialog
                        trigger={
                          <Button variant="ghost" size="sm">
                            Adjust
                          </Button>
                        }
                        title={`Adjust @${u.username}'s ${b.symbol} balance`}
                        description={`Available now: ${b.available} ${b.symbol} on ${b.network}. Only the available balance changes; it can't go below zero. The user isn't notified.`}
                        fields={[
                          { name: "direction", label: "Change", kind: "choice", options: [{ value: "add", label: "Add" }, { value: "subtract", label: "Subtract" }], defaultValue: "add" },
                          { name: "amount", label: `Amount (${b.symbol})`, mono: true, inputMode: "decimal", placeholder: "0.00", fill: b.hasFunds ? { label: "All available", value: b.available } : undefined },
                          { name: "reason", label: "Reason (internal, not shown to the user)", kind: "textarea" },
                        ]}
                        submitLabel="Save adjustment"
                        success="Balance updated"
                        onSubmit={(v) =>
                          adjustBalance({ id, assetKey: b.assetKey, direction: v.direction === "subtract" ? "subtract" : "add", amount: v.amount!, reason: v.reason! })
                        }
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {u.adjustments.length > 0 && (
              <div className="mt-4 border-t pt-3">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Manual adjustments</p>
                <ul className="space-y-2 text-xs">
                  {u.adjustments.map((e) => (
                    <li key={e.id}>
                      <p className="flex justify-between gap-2">
                        <span className={e.amount.startsWith("-") ? "font-mono text-red-700" : "font-mono text-emerald-700"}>
                          {e.amount.startsWith("-") ? "" : "+"}
                          {e.amount} {e.symbol}
                        </span>
                        <time className="text-muted-foreground">{fmtDateTime(e.at)}</time>
                      </p>
                      <p className="text-muted-foreground">
                        {e.note}
                        {e.by ? ` · @${e.by}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
          <Card title="Payout wallets">
            {u.wallets.length === 0 ? (
              <p className="text-sm text-muted-foreground">None saved.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {u.wallets.map((w) => (
                  <li key={w.id}>
                    <p className="font-medium text-navy-900">
                      {w.label} <span className="font-normal text-muted-foreground">· {assetShort(w.assetKey)}</span>
                    </p>
                    <p className="truncate font-mono text-xs text-muted-foreground" title={w.address}>
                      {w.address}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Risk flags">
            {u.risk.length === 0 ? (
              <p className="text-sm text-muted-foreground">No flags.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {u.risk.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2">
                    <span>{r.rule.replace(/_/g, " ")}</span>
                    <Tag tone={r.resolved ? "neutral" : r.severity === "high" ? "danger" : "warning"}>{r.resolved ? "resolved" : r.severity}</Tag>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
