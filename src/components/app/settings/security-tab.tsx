"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { CheckCircle2, KeyRound, Laptop, Loader2, LogIn, LogOut, Lock, Mail, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Field, FormError, FormNotice, PasswordField } from "@/components/auth/form-bits";
import { postAuth } from "@/lib/auth/client";
import { errorMessage } from "@/lib/convex-error";
import { validatePassword } from "../../../../convex/lib/validation";
import { fmtDateTime } from "@/lib/tx-format";
import { Section } from "./section";

function PasswordForm({ email, username }: { email: string; username: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const bad = !current ? "Enter your current password." : validatePassword(next, { email, username }) ?? (next !== confirm ? "The new passwords don't match." : null);
    if (bad) return setError(bad);
    setPending(true);
    setError(null);
    const r = await postAuth("change-password", { currentPassword: current, newPassword: next });
    if (!r.ok) {
      setPending(false);
      return setError(r.error ?? "Couldn't change your password.");
    }
    // The session was rotated: reload so the dashboard picks up the new one.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload picks up the rotated session cookie
    window.location.assign("/app/settings?tab=security&changed=password");
  }

  return (
    <form onSubmit={submit} className="max-w-md space-y-4" noValidate>
      <PasswordField id="current-password" label="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      <PasswordField id="new-password" label="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} hint="At least 10 characters. We also check it against known data breaches." />
      <PasswordField id="confirm-password" label="Confirm new password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <FormError message={error} />
      <Button type="submit" disabled={pending} className="bg-emerald-600 text-white hover:bg-emerald-700">
        {pending && <Loader2 className="size-4 animate-spin" />} Change password
      </Button>
      <p className="text-xs text-muted-foreground">You stay signed in here. Every other device is signed out.</p>
    </form>
  );
}

function EmailForm({ email }: { email: string }) {
  const [step, setStep] = useState<"enter" | "code">("enter");
  const [newEmail, setNewEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    const addr = newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(addr)) return setError("Enter a valid email address.");
    if (addr === email) return setError("That's already your email address.");
    setPending(true);
    setError(null);
    const r = await postAuth("change-email", { newEmail: addr });
    setPending(false);
    if (!r.ok) return setError(r.error ?? "Couldn't start the change. Please try again.");
    setStep("code");
  }

  async function confirmCode(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code.");
    setPending(true);
    setError(null);
    const r = await postAuth("confirm-email", { newEmail: newEmail.trim().toLowerCase(), code });
    setPending(false);
    if (!r.ok) return setError("That code is incorrect or has expired.");
    setDone(true);
    setStep("enter");
    setNewEmail("");
    setCode("");
  }

  if (step === "code") {
    return (
      <form onSubmit={confirmCode} className="max-w-md space-y-4" noValidate>
        <FormNotice>
          If <strong>{newEmail}</strong> isn&apos;t already in use, we sent a 6-digit code to it. We also told your current address about this change.
        </FormNotice>
        <Field id="email-code" label="Code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="h-11 font-mono tracking-[0.4em]" />
        <FormError message={error} />
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} className="bg-emerald-600 text-white hover:bg-emerald-700">
            {pending && <Loader2 className="size-4 animate-spin" />} Confirm new email
          </Button>
          <Button type="button" variant="ghost" onClick={() => setStep("enter")}>
            Back
          </Button>
        </div>
      </form>
    );
  }
  return (
    <form onSubmit={start} className="max-w-md space-y-4" noValidate>
      {done && <FormNotice>Your email address was changed.</FormNotice>}
      <p className="text-sm">
        Current email: <span className="font-medium text-navy-900">{email}</span>
      </p>
      <Field id="new-email" label="New email address" type="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
      <FormError message={error} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />} Send code
      </Button>
    </form>
  );
}

function AntiPhishing({ code }: { code: string }) {
  const save = useMutation(api.account.setAntiPhishingCode);
  const [value, setValue] = useState(code);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await save({ code: value });
      toast.success(value.trim() ? "Anti-phishing code saved" : "Anti-phishing code removed");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="apc">Your code</Label>
          <Input id="apc" value={value} maxLength={20} onChange={(e) => setValue(e.target.value)} placeholder="e.g. blue-heron" className="h-11 font-mono" autoComplete="off" spellCheck={false} />
        </div>
        <Button type="submit" variant="outline" className="h-11" disabled={pending || value === code}>
          {pending && <Loader2 className="size-4 animate-spin" />} Save code
        </Button>
      </div>
      <FormError message={error} />
      {code && (
        <div className="overflow-hidden rounded-lg border text-xs">
          <div className="bg-navy-950 px-3 py-1.5 font-semibold text-white">EscrowShield</div>
          <div className="bg-navy-900 px-3 py-1.5 text-emerald-200">
            Your anti-phishing code: <strong className="font-mono">{code}</strong>
          </div>
          <p className="px-3 py-2 text-muted-foreground">This is how the top of every email from us looks. No code, or the wrong code, means the email isn&apos;t from us.</p>
        </div>
      )}
    </form>
  );
}

const EVENT: Record<string, { label: string; icon: typeof LogIn; tone: string }> = {
  login: { label: "Signed in", icon: LogIn, tone: "text-emerald-700" },
  logout: { label: "Signed out", icon: LogOut, tone: "text-muted-foreground" },
  password_change: { label: "Password changed", icon: KeyRound, tone: "text-navy-700" },
  password_reset: { label: "Password reset", icon: KeyRound, tone: "text-navy-700" },
  failed_login: { label: "Failed sign-in attempt", icon: ShieldAlert, tone: "text-amber-700" },
  locked: { label: "Sign-in locked", icon: Lock, tone: "text-red-700" },
};

function Sessions() {
  const s = useAuthedQuery(api.account.security);
  const revoke = useMutation(api.account.revokeSession);
  const revokeOthers = useMutation(api.account.revokeOtherSessions);
  if (!s) return <Skeleton className="h-64 w-full rounded-2xl" />;
  const others = s.sessions.filter((x) => !x.current).length;
  return (
    <>
      <Section title="Where you're signed in" description="Sign out any device you don't recognise, then change your password.">
        <ul className="divide-y">
          {s.sessions.map((x) => (
            <li key={x.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-navy-700">
                <Laptop className="size-4" />
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-navy-900">
                  {x.device}
                  {x.current && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">This device</span>}
                </p>
                <p className="text-muted-foreground">
                  {x.ip ?? "Unknown IP"} · active {fmtDateTime(x.lastSeenAt)}
                </p>
              </div>
              {!x.current && (
                <Button variant="ghost" size="sm" onClick={() => void revoke({ id: x.id as Id<"authSessions"> }).then(() => toast.success("Signed out that device"))}>
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
        {others > 0 && (
          <Button variant="outline" size="sm" className="mt-4" onClick={() => void revokeOthers({}).then((n) => toast.success(`Signed out ${n} other ${n === 1 ? "device" : "devices"}`))}>
            Sign out all other devices
          </Button>
        )}
      </Section>
      <Section title="Recent sign-in activity" description="The last 20 security events on your account.">
        {s.history.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          <ul className="space-y-3">
            {s.history.map((h) => {
              const e = EVENT[h.event] ?? { label: h.event, icon: LogIn, tone: "text-muted-foreground" };
              return (
                <li key={h.id} className="flex items-start gap-3 text-sm">
                  <e.icon className={`mt-0.5 size-4 shrink-0 ${e.tone}`} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-navy-900">{e.label}</p>
                    <p className="truncate text-muted-foreground">
                      {h.device}
                      {h.ip ? ` · ${h.ip}` : ""}
                    </p>
                  </div>
                  <time className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(h.at)}</time>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </>
  );
}

export function SecurityTab({ justChanged }: { justChanged: string | null }) {
  const me = useAuthedQuery(api.users.me);
  const p = useAuthedQuery(api.account.profile);
  if (!me || !p) return <Skeleton className="h-96 w-full rounded-2xl" />;
  return (
    <div className="space-y-6">
      {justChanged === "password" && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="size-4" /> Your password was changed and your other devices were signed out.
        </div>
      )}
      <Section title="Password">
        <PasswordForm email={me.email} username={me.username} />
      </Section>
      <Section title="Email address" description="We send a code to the new address to confirm it's yours.">
        <div className="flex gap-3">
          <Mail className="mt-0.5 hidden size-4 text-muted-foreground sm:block" />
          <div className="flex-1">
            <EmailForm email={me.email} />
          </div>
        </div>
      </Section>
      <Section title="Anti-phishing code" description="A word or phrase we print at the top of every email, so you can tell real EscrowShield emails from fakes.">
        <AntiPhishing key={p.antiPhishingCode} code={p.antiPhishingCode} />
      </Section>
      <Sessions />
    </div>
  );
}
