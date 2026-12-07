"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const SUPPORT_TOPICS = [
  "A transaction",
  "Paying",
  "Payouts and refunds",
  "Identity verification",
  "My account",
  "Report a scam or fake site",
  "Security issue",
  "Business enquiry",
  "Something else",
] as const;

/** Contact form (§4): saved to supportTickets and emailed to support. */
export function ContactForm({
  defaultTopic,
  compact,
  submitLabel = "Send message",
  messagePlaceholder = "How can we help?",
}: {
  defaultTopic?: (typeof SUPPORT_TOPICS)[number];
  compact?: boolean;
  submitLabel?: string;
  messagePlaceholder?: string;
}) {
  const create = useMutation(api.support.createTicket);
  const [form, setForm] = useState({ name: "", email: "", topic: defaultTopic ?? "", txRef: "", message: "", website: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.topic) {
      setError("Choose a topic.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const r = await create({
        name: form.name,
        email: form.email,
        topic: form.topic,
        txRef: form.txRef || undefined,
        message: form.message,
        website: form.website || undefined,
      });
      if (!r.ok) setError(r.error);
      else setSent(true);
    } catch {
      setError("We couldn't send your message. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-950" role="status">
        <CheckCircle2 className="size-6 text-emerald-600" />
        <p className="mt-3 font-heading text-lg font-semibold">Thanks — we&apos;ve got your message.</p>
        <p className="mt-1 text-sm">We&apos;ll reply by email as soon as we can. Keep an eye on your inbox and spam folder.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="c-name">Name</Label>
          <Input id="c-name" className="h-11" autoComplete="name" value={form.name} onChange={(e) => set("name")(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="c-email">Email</Label>
          <Input id="c-email" className="h-11" type="email" autoComplete="email" required value={form.email} onChange={(e) => set("email")(e.target.value)} />
        </div>
      </div>
      {!compact && (
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="c-topic">Topic</Label>
            <Select value={form.topic} onValueChange={set("topic")}>
              <SelectTrigger id="c-topic" className="h-11 w-full">
                <SelectValue placeholder="Choose a topic" />
              </SelectTrigger>
              <SelectContent>
                {SUPPORT_TOPICS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-ref">Transaction ID (optional)</Label>
            <Input id="c-ref" className="h-11 font-mono uppercase" placeholder="ES-AB12C" value={form.txRef} onChange={(e) => set("txRef")(e.target.value)} />
          </div>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="c-msg">Message</Label>
        <Textarea id="c-msg" rows={compact ? 3 : 6} placeholder={messagePlaceholder} value={form.message} onChange={(e) => set("message")(e.target.value)} />
      </div>
      {/* Honeypot: hidden from people, filled by bots */}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set("website")(e.target.value)} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending} className="h-11">
        {pending && <Loader2 className="size-4 animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  );
}
