import { EMAIL_RE, PASSWORD, USERNAME_RE } from "./constants";

/** Shared by the browser forms and the server (server is authoritative). */
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function normalizeUsername(username: string) {
  return username.trim().toLowerCase();
}

export function validateEmail(email: string): string | null {
  return EMAIL_RE.test(email) && email.length <= 254 ? null : "Enter a valid email address.";
}

export function validateUsername(username: string): string | null {
  return USERNAME_RE.test(username)
    ? null
    : "Usernames are 3–20 characters: lowercase letters, numbers and underscores.";
}

/** Local password rules (the breached-password check runs separately on the server). */
export function validatePassword(password: string, ctx: { email?: string; username?: string } = {}): string | null {
  if (password.length < PASSWORD.min) return `Use at least ${PASSWORD.min} characters.`;
  if (password.length > PASSWORD.max) return `Use at most ${PASSWORD.max} characters.`;
  const lower = password.toLowerCase();
  const local = ctx.email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 3 && lower.includes(local)) return "Your password can't contain your email.";
  if (ctx.username && ctx.username.length >= 3 && lower.includes(ctx.username.toLowerCase())) {
    return "Your password can't contain your username.";
  }
  return null;
}
