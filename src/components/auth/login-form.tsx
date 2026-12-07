"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { postAuth, safeNext } from "@/lib/auth/client";
import { Field, FormError, PasswordField, SubmitButton } from "./form-bits";
import { Turnstile, turnstileConfigured } from "./turnstile";

export function LoginForm({ kind = "user" }: { kind?: "user" | "admin" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setTurnstileToken(t), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const r = await postAuth(kind === "admin" ? "admin-login" : "login", {
      email,
      password,
      turnstileToken: turnstileToken ?? undefined,
    });
    setPending(false);
    if (r.captchaRequired && turnstileConfigured) setCaptcha(true);
    if (!r.ok) {
      setError(r.error ?? "Incorrect email or password.");
      setTurnstileToken(null);
      return;
    }
    // A full page load (not a client-side navigation): it can't reuse a dashboard that the
    // router kept in memory from before, still holding a "signed out" state.
    if (kind === "admin") {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- deliberate full load, see above
      window.location.assign("/admin");
      return;
    }
    if (r.emailVerified === false) {
      await postAuth("resend-code", { email });
      router.replace(`/verify-email?email=${encodeURIComponent(email)}${params.get("next") ? `&next=${encodeURIComponent(safeNext(params.get("next")))}` : ""}`);
      return;
    }
    window.location.assign(safeNext(params.get("next"))); // full load, as above
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <div className="space-y-1.5">
        <PasswordField
          id="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <div className="text-right">
          <Link href="/forgot-password" className="text-sm font-medium text-emerald-700 hover:underline">
            Forgot password?
          </Link>
        </div>
      </div>
      {captcha && <Turnstile onToken={onToken} />}
      <FormError message={error} />
      <SubmitButton pending={pending}>{kind === "admin" ? "Sign in to admin" : "Log in"}</SubmitButton>
    </form>
  );
}
