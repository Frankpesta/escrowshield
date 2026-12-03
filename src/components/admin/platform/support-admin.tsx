"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { ArrowLeft, ChevronRight, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, Empty, Facts, Loading, PageHeader, Tag } from "@/components/admin/money/shared";
import { errorMessage } from "@/lib/convex-error";
import { fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";

type Status = "open" | "pending" | "closed";
const TONE = { open: "warning", pending: "info", closed: "neutral" } as const;
const LABEL: Record<Status, string> = { open: "Needs reply", pending: "Waiting on them", closed: "Closed" };

/** /admin/support, or one ticket with ?id= */
export function SupportAdmin() {
  const id = useSearchParams().get("id") as Id<"supportTickets"> | null;
  return id ? <Ticket id={id} /> : <Inbox />;
}

function Inbox() {
  const [status, setStatus] = useState<Status | "">("open");
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);
  const rows = useAuthedQuery(api.adminSupport.list, { status: status || undefined, search: search || undefined });
  const counts = useAuthedQuery(api.adminSupport.counts);
  const tabs: { v: Status | ""; label: string; n?: number }[] = [
    { v: "open", label: LABEL.open, n: counts?.open },
    { v: "pending", label: LABEL.pending, n: counts?.pending },
    { v: "closed", label: "Closed" },
    { v: "", label: "All" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Support tickets" description="Requests from the contact form and the in-app help. Replies are emailed to the requester." />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" className="inline-flex flex-wrap rounded-lg border bg-white p-1 text-sm">
          {tabs.map((t) => (
            <button
              key={t.label}
              role="tab"
              aria-selected={status === t.v}
              onClick={() => setStatus(t.v)}
              className={cn("rounded-md px-3 py-1.5 font-medium", status === t.v ? "bg-navy-900 text-white" : "text-muted-foreground hover:text-navy-900")}
            >
              {t.label}
              {t.n ? <span className="ml-1.5 tabular-nums opacity-80">{t.n}</span> : null}
            </button>
          ))}
        </div>
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Email, name, ES-… or text"
            aria-label="Search tickets"
            className="h-10 w-full rounded-lg border bg-white pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
      </div>
      <Card className="overflow-hidden [&>div]:p-0">
        {rows === undefined ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <Empty>{status === "open" ? "Inbox zero. Nothing needs a reply." : "No tickets here."}</Empty>
        ) : (
          <ul className="divide-y">
            {rows.map((t) => (
              <li key={t.id} className="relative flex items-center gap-4 px-5 py-4 hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/support?id=${t.id}`} className="font-medium text-navy-900 after:absolute after:inset-0">
                      {t.topic}
                    </Link>
                    <Tag tone={TONE[t.status]}>{LABEL[t.status]}</Tag>
                    {t.txRef && <Tag>{t.txRef}</Tag>}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {t.name ? `${t.name} · ` : ""}
                    {t.email} — {t.lastBy === "admin" ? "You: " : ""}
                    {t.preview}
                  </p>
                </div>
                <div className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
                  <p>{fmtDateTime(t.updatedAt)}</p>
                  {t.assignedTo && <p>@{t.assignedTo}</p>}
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Ticket({ id }: { id: Id<"supportTickets"> }) {
  const t = useAuthedQuery(api.adminSupport.get, { id });
  const reply = useMutation(api.adminSupport.reply);
  const setStatus = useMutation(api.adminSupport.setStatus);
  const assign = useMutation(api.adminSupport.assign);
  const router = useRouter();
  const pathname = usePathname();
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);

  if (t === undefined) return <Loading rows={5} />;
  if (t === null) return <Empty>Ticket not found.</Empty>;

  async function send(next: Status) {
    if (body.trim().length < 2) return toast.error("Write a reply first.");
    setPending(true);
    try {
      await reply({ id, body, status: next });
      setBody("");
      toast.success(next === "closed" ? "Replied and closed" : "Reply sent");
      if (next === "closed") router.push(pathname);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  const thread = [{ by: "user" as const, author: t.name ?? t.email, body: t.message, at: t.createdAt }, ...t.replies.map((r) => ({ ...r, author: r.by === "admin" ? `@${r.author ?? "admin"}` : (t.name ?? t.email) }))];

  return (
    <div className="space-y-6">
      <Link href="/admin/support" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-navy-900">
        <ArrowLeft className="size-4" /> Support tickets
      </Link>
      <PageHeader
        title={t.topic}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Tag tone={TONE[t.status]}>{LABEL[t.status]}</Tag> opened {fmtDateTime(t.createdAt)}
          </span>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => void assign({ id, toMe: !t.assignedTo })}>
              {t.assignedTo ? "Unassign" : "Assign to me"}
            </Button>
            {t.status !== "closed" ? (
              <Button variant="outline" onClick={() => void setStatus({ id, status: "closed" }).then(() => toast.success("Ticket closed"))}>
                Close
              </Button>
            ) : (
              <Button variant="outline" onClick={() => void setStatus({ id, status: "open" })}>
                Reopen
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <ol className="space-y-4">
            {thread.map((m, i) => (
              <li key={i} className={cn("rounded-xl border p-4", m.by === "admin" ? "border-emerald-200 bg-emerald-50/50 sm:ml-10" : "bg-white sm:mr-10")}>
                <div className="mb-2 flex justify-between gap-3 text-xs text-muted-foreground">
                  <span className="font-medium text-navy-900">{m.by === "admin" ? `EscrowShield (${m.author})` : m.author}</span>
                  <time>{fmtDateTime(m.at)}</time>
                </div>
                <p className="text-sm whitespace-pre-wrap text-navy-900">{m.body}</p>
              </li>
            ))}
          </ol>
          <Card title="Reply">
            <Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Your reply is emailed to the requester. Never ask for passwords or ask them to send crypto." />
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={pending} onClick={() => void send("closed")}>
                Reply and close
              </Button>
              <Button disabled={pending} onClick={() => void send("pending")} className="bg-emerald-600 text-white hover:bg-emerald-700">
                {pending && <Loader2 className="size-4 animate-spin" />} Send reply
              </Button>
            </div>
          </Card>
        </div>
        <Card title="Requester">
          <Facts
            items={[
              ["Name", t.name],
              ["Email", <span key="e" className="break-all">{t.email}</span>],
              [
                "Account",
                t.user ? (
                  <Link key="u" href={`/admin/users/view?id=${t.user.id}`} className="text-emerald-700 hover:underline">
                    @{t.user.username}
                  </Link>
                ) : (
                  "No account"
                ),
              ],
              ...(t.user ? ([["Identity", t.user.kycStatus], ["Status", t.user.status]] as [string, string][]) : []),
              [
                "Deal",
                t.txId ? (
                  <Link key="d" href={`/admin/transactions/view?id=${t.txId}`} className="text-emerald-700 hover:underline">
                    {t.txRef}
                  </Link>
                ) : (
                  (t.txRef ?? null)
                ),
              ],
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
