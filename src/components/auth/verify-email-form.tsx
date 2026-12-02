"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Button } from "@/components/ui/button";
import { postAuth, safeNext } from "@/lib/auth/client";
import { Field, FormError, FormNotice, SubmitButton } from "./form-bits";

export function VerifyEmailForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (code.length !== 6) return;
    setPending(true);
    setError(null);
    const r = await postAuth("verify-email", { email, code });
    setPending(false);
    if (!r.ok) {
      setError(r.error ?? "That code is incorrect or has expired.");
      setCode("");
      return;
    }
    router.replace(safeNext(params.get("next")));
  }

  async function resend() {
    setNotice(null);
    await postAuth("resend-code", { email });
    setNotice("If that email needs verifying, a new code is on its way. Check your inbox and spam folder.");
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      {!params.get("email") && (
        <Field id="email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      )}
      <div className="space-y-2">
        <InputOTP
          maxLength={6}
          value={code}
          onChange={(v) => {
            setCode(v);
            if (error) setError(null);
          }}
          inputMode="numeric"
          pattern="^[0-9]*$"
          autoFocus
          aria-label="6-digit code"
          containerClassName="justify-center"
        >
          <InputOTPGroup>
            {Array.from({ length: 6 }, (_, i) => (
              <InputOTPSlot key={i} index={i} aria-invalid={!!error || undefined} className="tabular-nums" />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </div>
      <FormError message={error} />
      {notice && <FormNotice>{notice}</FormNotice>}
      <SubmitButton pending={pending}>Verify email</SubmitButton>
      <Button type="button" variant="ghost" className="w-full" onClick={resend}>
        Send a new code
      </Button>
    </form>
  );
}
