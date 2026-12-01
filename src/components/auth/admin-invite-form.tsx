"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { postAuth } from "@/lib/auth/client";
import { validatePassword, validateUsername } from "../../../convex/lib/validation";
import { Field, FormError, PasswordField, SubmitButton } from "./form-bits";

export function AdminInviteForm() {
  const router = useRouter();
  const { token } = useParams<{ token: string }>();
  const [email, setEmail] = useState<string | null | false>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    postAuth("admin-invite-check", { token }).then((r) => setEmail(r.ok ? (r.email ?? "") : false));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local = validateUsername(username) ?? validatePassword(password, { email: email || undefined, username });
    if (local) {
      setError(local);
      return;
    }
    setPending(true);
    setError(null);
    const r = await postAuth("admin-invite-accept", { token, username, password });
    setPending(false);
    if (!r.ok) {
      setError(r.error ?? "We couldn't activate your account.");
      return;
    }
    router.replace("/admin/login?activated=1");
  }

  if (email === null) return <Loader2 className="size-5 animate-spin text-muted-foreground" />;
  if (email === false) return <FormError message="This invite is invalid or has expired. Ask an existing admin for a new one." />;
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field id="email" label="Email" value={email} disabled readOnly />
      <Field id="username" label="Admin username" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} />
      <PasswordField id="password" autoComplete="new-password" hint="At least 10 characters." value={password} onChange={(e) => setPassword(e.target.value)} />
      <FormError message={error} />
      <SubmitButton pending={pending}>Activate admin account</SubmitButton>
    </form>
  );
}
