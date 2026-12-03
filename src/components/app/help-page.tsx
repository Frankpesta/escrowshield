"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { BookOpen, CheckCircle2, ChevronDown, LifeBuoy, Loader2, MessageSquare, Search } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-bits";
import { SUPPORT_TOPICS } from "@/components/marketing/contact-form";
import { errorMessage } from "@/lib/convex-error";
import { fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";

const STATUS = {
  open: { label: "With our team", tone: "bg-amber-50 text-amber-900 ring-amber-200" },
  pending: { label: "Replied", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  closed: { label: "Closed", tone: "bg-slate-100 text-slate-700 ring-slate-200" },
} as const;

const QUICK = [
  { href: "/help/paying", label: "Paying for a deal" },
  { href: "/help/delivering", label: "Delivering" },
  { href: "/help/payouts-and-refunds", label: "Payouts and refunds" },
  { href: "/help/identity-verification", label: "Identity verification" },
  { href: "/fees", label: "Fees" },
];

function HelpSearch() {
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 250);
    return () => clearTimeout(t);
  }, [input]);
  const hits = useQuery(api.content.searchHelp, q.length >= 2 ? { q } : "skip");
  return (
    <section className="rounded-2xl border bg-white p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-semibold text-navy-900">
        <BookOpen className="size-4 text-emerald-600" /> Search the help centre
      </h2>
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. wrong network, underpaid, delivery proof" aria-label="Search help articles" className="h-11 pl-9" />
      </div>
      {q.length >= 2 ? (
        hits === undefined ? (
          <Skeleton className="mt-4 h-24 w-full" />
        ) : hits.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No articles match. Ask us below and we&apos;ll help.</p>
        ) : (
          <ul className="mt-4 divide-y">
            {hits.map((h) => (
              <li key={`${h.kind}-${h.slug}`}>
                <Link href={h.kind === "faq" ? "/faq" : `/help/${h.category}/${h.slug}`} target="_blank" className="block py-3 hover:bg-muted/30">
                  <p className="text-sm font-medium text-navy-900">{h.title}</p>
                  <p className="line-clamp-1 text-sm text-muted-foreground">{h.snippet}</p>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {QUICK.map((l) => (
            <Link key={l.href} href={l.href} target="_blank" className="rounded-full border px-3 py-1.5 text-sm text-navy-800 hover:border-emerald-500 hover:text-emerald-700">
              {l.label}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function NewTicket({ defaultRef }: { defaultRef: string }) {
  const me = useAuthedQuery(api.users.me);
  const create = useMutation(api.support.createTicket);
  const [topic, setTopic] = useState<string>(defaultRef ? "A transaction" : "");
  const [txRef, setTxRef] = useState(defaultRef);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!me) return;
    if (!topic) return setError("Choose a topic.");
    setPending(true);
    setError(null);
    try {
      const r = await create({ name: me.displayName ?? me.username, email: me.email, topic, txRef: txRef.trim() || undefined, message });
      if (!r.ok) return setError(r.error);
      setSent(true);
      setMessage("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-2xl border bg-white p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-semibold text-navy-900">
        <LifeBuoy className="size-4 text-emerald-600" /> Contact support
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">We reply by email and here. We&apos;ll never ask for your password or ask you to send crypto anywhere.</p>
      {sent ? (
        <div className="mt-4 flex items-start gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">Thanks, we&apos;ve got your message.</p>
            <button type="button" onClick={() => setSent(false)} className="mt-1 font-medium underline">
              Send another
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="h-topic">Topic</Label>
              <select id="h-topic" value={topic} onChange={(e) => setTopic(e.target.value)} className="h-11 w-full rounded-md border bg-white px-3 text-sm">
                <option value="">Choose a topic</option>
                {SUPPORT_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="h-ref">
                Transaction ID <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input id="h-ref" value={txRef} onChange={(e) => setTxRef(e.target.value.toUpperCase())} placeholder="ES-AB12C" className="h-11 font-mono" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="h-msg">Message</Label>
            <Textarea id="h-msg" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What happened, and what would you like us to do?" />
          </div>
          <FormError message={error} />
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">Replies go to {me?.email ?? "your email"}.</p>
            <Button type="submit" disabled={pending || !me} className="bg-emerald-600 text-white hover:bg-emerald-700">
              {pending && <Loader2 className="size-4 animate-spin" />} Send
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

type Ticket = NonNullable<ReturnType<typeof useAuthedQuery<typeof api.support.mine>>>[number];

function TicketItem({ t, open, onToggle }: { t: Ticket; open: boolean; onToggle: () => void }) {
  const reply = useMutation(api.support.reply);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const s = STATUS[t.status];
  return (
    <li id={`ticket-${t.id}`} className="scroll-mt-24">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 py-3 text-left">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-navy-900">
            {t.topic}
            {t.txRef && <span className="ml-2 font-mono text-xs text-muted-foreground">{t.txRef}</span>}
          </p>
          <p className="text-xs text-muted-foreground">
            Sent {fmtDateTime(t.createdAt)} · {t.replies.length} {t.replies.length === 1 ? "reply" : "replies"}
          </p>
        </div>
        <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", s.tone)}>{s.label}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-3 pb-4">
          {[{ by: "user" as const, body: t.message, at: t.createdAt }, ...t.replies].map((m, i) => (
            <div key={i} className={cn("rounded-xl p-3 text-sm", m.by === "admin" ? "bg-emerald-50 text-navy-900 sm:mr-8" : "bg-muted/60 sm:ml-8")}>
              <p className="mb-1 text-xs text-muted-foreground">
                {m.by === "admin" ? "EscrowShield support" : "You"} · {fmtDateTime(m.at)}
              </p>
              <p className="whitespace-pre-wrap">{m.body}</p>
            </div>
          ))}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPending(true);
              try {
                await reply({ id: t.id as Id<"supportTickets">, body });
                setBody("");
                toast.success("Reply sent");
              } catch (err) {
                toast.error(errorMessage(err));
              } finally {
                setPending(false);
              }
            }}
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
          >
            <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t.status === "closed" ? "Replying reopens this request" : "Write a reply"} aria-label="Reply" />
            <Button type="submit" variant="outline" disabled={pending || body.trim().length < 2}>
              {pending && <Loader2 className="size-4 animate-spin" />} Reply
            </Button>
          </form>
        </div>
      )}
    </li>
  );
}

function MyTickets({ focus }: { focus: string | null }) {
  const tickets = useAuthedQuery(api.support.mine);
  const [openId, setOpenId] = useState<string | null>(focus);
  useEffect(() => {
    if (focus && tickets?.some((t) => t.id === focus)) document.getElementById(`ticket-${focus}`)?.scrollIntoView({ behavior: "smooth" });
  }, [focus, tickets]);
  if (tickets === undefined) return <Skeleton className="h-32 w-full rounded-2xl" />;
  if (tickets.length === 0) return null;
  return (
    <section className="rounded-2xl border bg-white p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-semibold text-navy-900">
        <MessageSquare className="size-4 text-emerald-600" /> Your requests
      </h2>
      <ul className="mt-2 divide-y">
        {tickets.map((t) => (
          <TicketItem key={t.id} t={t} open={openId === t.id} onToggle={() => setOpenId((o) => (o === t.id ? null : t.id))} />
        ))}
      </ul>
    </section>
  );
}

/** /app/help: search, past requests and a pre-filled contact form (spec §5.11). ?tx=ES-… pre-fills the deal. */
export function HelpPage() {
  const p = useSearchParams();
  const tx = (p.get("tx") ?? "").toUpperCase();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Help</h1>
        <p className="mt-1 text-muted-foreground">Find an answer, or ask our team. Funds stay safe in escrow while we help.</p>
      </div>
      <HelpSearch />
      <MyTickets focus={p.get("ticket")} />
      <NewTicket defaultRef={/^ES-[A-Z0-9]{5,8}$/.test(tx) ? tx : ""} />
    </div>
  );
}
