"use client";

export type AuthResponse = {
  ok: boolean;
  error?: string;
  captchaRequired?: boolean;
  emailVerified?: boolean;
  email?: string;
  retryAt?: number;
};

/** POST to /api/auth/<action>. Network failures become a friendly error. */
export async function postAuth(action: string, body: Record<string, unknown>): Promise<AuthResponse> {
  try {
    const res = await fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
    const data = (await res.json().catch(() => ({}))) as AuthResponse;
    if (!res.ok && data.ok === undefined) return { ok: false, error: "Something went wrong. Please try again." };
    return data;
  } catch {
    return { ok: false, error: "Can't reach EscrowShield. Check your connection and try again." };
  }
}

/** Only allow same-site relative redirects after login. */
export function safeNext(next: string | null, fallback = "/app") {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  return next;
}
