import "server-only";
import type { NextRequest } from "next/server";

/** Convex HTTP-actions origin (".convex.site", or local port 3211). */
export function convexSiteUrl(): string {
  const site = process.env.CONVEX_SITE_URL ?? process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
  if (site) return site;
  const cloud = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!cloud) throw new Error("NEXT_PUBLIC_CONVEX_URL is not set");
  if (cloud.endsWith(".convex.cloud")) return cloud.replace(/\.convex\.cloud$/, ".convex.site");
  // Local backend: cloud on :3210, site on :3211.
  const u = new URL(cloud);
  u.port = String(Number(u.port || 80) + 1);
  return u.origin;
}

export function clientIp(req: NextRequest): string | undefined {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? undefined;
}

/** CSRF: every state-changing request must come from our own origin. */
export function originAllowed(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set([req.nextUrl.origin]);
  if (process.env.APP_URL) allowed.add(new URL(process.env.APP_URL).origin);
  return allowed.has(origin);
}

/** Cloudflare Turnstile. Without TURNSTILE_SECRET_KEY (local dev) every check passes. */
export async function verifyTurnstile(token: unknown, ip?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (typeof token !== "string" || !token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5000),
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

export const turnstileEnabled = () => !!process.env.TURNSTILE_SECRET_KEY;

/** Forward to a Convex /auth/* HTTP action with the shared internal secret. */
export async function callConvexAuth<T = Record<string, unknown>>(
  path: string,
  body: Record<string, unknown>,
  client: { ip?: string; userAgent?: string; deviceId?: string; captchaVerified?: boolean },
): Promise<T> {
  const secret = process.env.AUTH_INTERNAL_SECRET;
  if (!secret) throw new Error("AUTH_INTERNAL_SECRET is not set");
  const res = await fetch(`${convexSiteUrl()}/auth/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Auth": secret,
      ...(client.ip ? { "X-Client-IP": client.ip } : {}),
      ...(client.userAgent ? { "X-Client-UA": client.userAgent.slice(0, 400) } : {}),
      ...(client.deviceId ? { "X-Device-Id": client.deviceId } : {}),
      ...(client.captchaVerified ? { "X-Captcha-Verified": "1" } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return (await res.json()) as T;
}
