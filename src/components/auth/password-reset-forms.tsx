"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { postAuth } from "@/lib/auth/client";
import { validatePassword } from "../../../convex/lib/validation";
import { Field, FormError, FormNotice, PasswordField, SubmitButton } from "./form-bits";
import { Turnstile, turnstileConfigured } from "./turnstile";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setTurnstileToken(t), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (turnstileConfigured && !turnstileToken) {
      setError("Please complete the security check.");
      return;
    }
    setPending(true);
    setError(null);
    const r = await postAuth("forgot", { email, turnstileToken: turnstileToken ?? undefined });
    setPending(false);
    if (!r.ok) {
      setError(r.error ?? "Something went wrong.");
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <FormNotice>
        If an account exists for <strong>{email}</strong>, we&apos;ve emailed a link to reset your password. It
        expires in 30 minutes.
      </FormNotice>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <Turnstile onToken={onToken} />
      <FormError message={error} />
      <SubmitButton pending={pending}>Email me a reset link</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ kind = "user" }: { kind?: "user" | "admin" }) {
  const router = useRouter();
  const { token } = useParams<{ token: string }>();
  const [valid, setValid] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    postAuth("reset-check", { token }).then((r) => setValid(r.ok));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local = validatePassword(password) ?? (password !== confirm ? "The passwords don't match." : null);
    if (local) {
      setError(local);
      return;
    }
    setPending(true);
    setError(null);
    const r = await postAuth("reset", { token, password });
    setPending(false);
    if (!r.ok) {
      setError(r.error ?? "We couldn't reset your password.");
      return;
    }
    router.replace(kind === "admin" ? "/admin/login?reset=1" : "/login?reset=1");
  }

  if (valid === null) return <Loader2 className="size-5 animate-spin text-muted-foreground" />;
  if (!valid) {
    return (
      <FormError
        message={
          <>
            This link is invalid or has expired.{" "}
            <Link href="/forgot-password" className="font-medium underline">
              Request a new one
            </Link>
            .
          </>
        }
      />
    );
  }
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <PasswordField id="password" label="New password" autoComplete="new-password" hint="At least 10 characters." value={password} onChange={(e) => setPassword(e.target.value)} />
      <PasswordField id="confirm" label="Confirm new password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <FormError message={error} />
      <SubmitButton pending={pending}>Set new password</SubmitButton>
    </form>
  );
}
