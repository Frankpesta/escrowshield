"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { postAuth, safeNext } from "@/lib/auth/client";
import {
  normalizeEmail,
  normalizeUsername,
  validateEmail,
  validatePassword,
  validateUsername,
} from "../../../convex/lib/validation";
import { Field, FormError, PasswordField, SubmitButton } from "./form-bits";
import { Turnstile, turnstileConfigured } from "./turnstile";

export function SignupForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"), "");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [accept, setAccept] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setTurnstileToken(t), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const em = normalizeEmail(email);
    const un = normalizeUsername(username);
    const local =
      validateEmail(em) ??
      validateUsername(un) ??
      validatePassword(password, { email: em, username: un }) ??
      (!accept ? "Please accept the terms to continue." : null) ??
      (turnstileConfigured && !turnstileToken ? "Please complete the security check." : null);
    if (local) {
      setError(local);
      return;
    }
    setPending(true);
    setError(null);
    const r = await postAuth("signup", {
      email: em,
      username: un,
      password,
      acceptTerms: accept,
      turnstileToken: turnstileToken ?? undefined,
    });
    setPending(false);
    if (!r.ok) {
      setError(r.error ?? "We couldn't create your account.");
      return;
    }
    router.push(`/verify-email?email=${encodeURIComponent(em)}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <Field
        id="username"
        label="Username"
        autoComplete="username"
        hint="Shown to the people you trade with. 3–20 characters."
        value={username}
        onChange={(e) => setUsername(e.target.value.toLowerCase())}
      />
      <PasswordField
        id="password"
        autoComplete="new-password"
        hint="At least 10 characters. Avoid passwords you use elsewhere."
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <label className="flex items-start gap-3 text-sm text-muted-foreground">
        <Checkbox checked={accept} onCheckedChange={(v) => setAccept(v === true)} className="mt-0.5" />
        <span>
          I agree to the{" "}
          <Link href="/legal/terms" className="font-medium text-emerald-700 hover:underline">
            Terms of service
          </Link>
          ,{" "}
          <Link href="/legal/escrow-instructions" className="font-medium text-emerald-700 hover:underline">
            Escrow instructions
          </Link>{" "}
          and{" "}
          <Link href="/legal/privacy" className="font-medium text-emerald-700 hover:underline">
            Privacy policy
          </Link>
          .
        </span>
      </label>
      <Turnstile onToken={onToken} />
      <FormError message={error} />
      <SubmitButton pending={pending}>Create account</SubmitButton>
    </form>
  );
}
