import { httpRouter } from "convex/server";
import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { safeEqual } from "./lib/crypto";
import { normalizeEmail } from "./lib/validation";
import type { Id } from "./_generated/dataModel";

/**
 * /auth/* endpoints are called only by the Next.js route handlers (/api/auth/*),
 * which add the shared AUTH_INTERNAL_SECRET plus the client's IP and user agent.
 */
const http = httpRouter();

type Client = { ip?: string; userAgent?: string; deviceId?: string; captchaVerified: boolean };
type Handler = (ctx: ActionCtx, body: Record<string, unknown>, client: Client) => Promise<unknown>;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const str = (x: unknown, max = 1000) => (typeof x === "string" ? x.slice(0, max) : "");

function authRoute(path: string, handler: Handler) {
  http.route({
    path,
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      const secret = process.env.AUTH_INTERNAL_SECRET;
      const given = req.headers.get("x-internal-auth") ?? "";
      if (!secret || !safeEqual(given, secret)) return json({ ok: false, error: "forbidden" }, 403);
      let body: Record<string, unknown> = {};
      try {
        body = (await req.json()) as Record<string, unknown>;
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400);
      }
      const client: Client = {
        ip: req.headers.get("x-client-ip") || undefined,
        userAgent: req.headers.get("x-client-ua")?.slice(0, 400) || undefined,
        deviceId: req.headers.get("x-device-id")?.slice(0, 64) || undefined,
        captchaVerified: req.headers.get("x-captcha-verified") === "1",
      };
      try {
        return json(await handler(ctx, body, client));
      } catch (e) {
        console.error(`auth route ${path} failed`, e);
        return json({ ok: false, error: "Something went wrong. Please try again." }, 500);
      }
    }),
  });
}

const kindOf = (b: Record<string, unknown>) => (b.kind === "admin" ? "admin" : "user") as "user" | "admin";

authRoute("/auth/signup", (ctx, b, c) =>
  ctx.runAction(internal.authNode.signup, {
    email: str(b.email, 254),
    username: str(b.username, 40),
    password: str(b.password, 256),
    acceptTerms: b.acceptTerms === true,
    ip: c.ip,
    userAgent: c.userAgent,
  }),
);

authRoute("/auth/verify-email", (ctx, b, c) =>
  ctx.runMutation(internal.authCore.verifyEmail, {
    email: normalizeEmail(str(b.email, 254)),
    code: str(b.code, 10),
    ip: c.ip,
    userAgent: c.userAgent,
    deviceId: c.deviceId,
  }),
);

authRoute("/auth/resend-code", async (ctx, b) => {
  await ctx.runMutation(internal.authCore.resendVerification, { email: normalizeEmail(str(b.email, 254)) });
  return { ok: true };
});

authRoute("/auth/login", (ctx, b, c) =>
  ctx.runAction(internal.authNode.login, {
    email: str(b.email, 254),
    password: str(b.password, 256),
    kind: kindOf(b),
    captchaVerified: c.captchaVerified,
    ip: c.ip,
    userAgent: c.userAgent,
    deviceId: c.deviceId,
  }),
);

authRoute("/auth/logout", async (ctx, b) => {
  const token = str(b.token, 200);
  if (token) await ctx.runMutation(internal.authCore.logout, { token });
  return { ok: true };
});

authRoute("/auth/token", async (ctx, b) => {
  const token = str(b.token, 200);
  if (!token) return { ok: false };
  const r = await ctx.runMutation(internal.authCore.mintToken, { token, kind: kindOf(b) });
  return r ? { ok: true, ...r } : { ok: false };
});

authRoute("/auth/forgot", async (ctx, b, c) => {
  await ctx.runMutation(internal.authCore.requestReset, { email: normalizeEmail(str(b.email, 254)), ip: c.ip });
  return { ok: true };
});

authRoute("/auth/reset-check", async (ctx, b) => {
  const r = await ctx.runMutation(internal.authCore.checkLinkToken, {
    token: str(b.token, 200),
    purpose: "reset_password",
    consume: false,
  });
  return { ok: !!r };
});

authRoute("/auth/reset", (ctx, b, c) =>
  ctx.runAction(internal.authNode.resetPassword, {
    token: str(b.token, 200),
    password: str(b.password, 256),
    ip: c.ip,
    userAgent: c.userAgent,
  }),
);

authRoute("/auth/change-password", (ctx, b, c) =>
  ctx.runAction(internal.authNode.changePassword, {
    sessionToken: str(b.token, 200),
    currentPassword: str(b.currentPassword, 256),
    newPassword: str(b.newPassword, 256),
    ip: c.ip,
    userAgent: c.userAgent,
  }),
);

authRoute("/auth/change-email", (ctx, b) =>
  ctx.runMutation(internal.authCore.startEmailChange, {
    token: str(b.token, 200),
    newEmail: normalizeEmail(str(b.newEmail, 254)),
  }),
);

authRoute("/auth/confirm-email", (ctx, b) =>
  ctx.runMutation(internal.authCore.confirmEmailChange, {
    token: str(b.token, 200),
    newEmail: normalizeEmail(str(b.newEmail, 254)),
    code: str(b.code, 10),
  }),
);

authRoute("/auth/admin-invite-check", async (ctx, b) => {
  const r = await ctx.runMutation(internal.authCore.checkLinkToken, {
    token: str(b.token, 200),
    purpose: "admin_invite",
    consume: false,
  });
  return r ? { ok: true, email: r.email } : { ok: false };
});

authRoute("/auth/admin-invite-accept", (ctx, b) =>
  ctx.runAction(internal.authNode.acceptAdminInvite, {
    token: str(b.token, 200),
    username: str(b.username, 40),
    password: str(b.password, 256),
  }),
);

// ───────────────────────── KYC documents (admins only) ─────────────────────────
// The admin console fetches each file with its Convex JWT (Authorization: Bearer) and
// shows it from a blob URL, so KYC files never get a shareable storage URL.

/**
 * Origins allowed to fetch KYC files: APP_URL plus its www/apex twin (the site may redirect
 * one to the other), and any extra origins in ALLOWED_ORIGINS (comma-separated).
 * The browser's Origin is echoed back only when it is on this list: a mismatch makes the
 * browser drop the response silently, with nothing in the Convex logs.
 */
function allowedOrigins(): Set<string> {
  const out = new Set<string>();
  const add = (raw: string) => {
    try {
      const u = new URL(raw.trim());
      out.add(u.origin);
      const twin = u.hostname.startsWith("www.") ? u.hostname.slice(4) : `www.${u.hostname}`;
      if (u.hostname !== "localhost" && !/^[\d.]+$/.test(u.hostname)) out.add(`${u.protocol}//${twin}${u.port ? `:${u.port}` : ""}`);
    } catch {
      /* ignore malformed entries */
    }
  };
  add(process.env.APP_URL ?? "http://localhost:3000");
  for (const o of (process.env.ALLOWED_ORIGINS ?? "").split(",")) if (o.trim()) add(o);
  return out;
}

const corsHeaders = (req: Request): Record<string, string> => {
  const origin = req.headers.get("origin") ?? "";
  return {
    ...(allowedOrigins().has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
};

http.route({
  path: "/kyc/file",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => new Response(null, { status: 204, headers: corsHeaders(req) })),
});

http.route({
  path: "/kyc/file",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const url = new URL(req.url);
    const id = url.searchParams.get("id") ?? "";
    const doc = url.searchParams.get("doc");
    const headers = { ...corsHeaders(req), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    if (doc !== "idFront" && doc !== "idBack" && doc !== "proofOfAddress") {
      return new Response("Bad request", { status: 400, headers });
    }
    let storageId;
    try {
      storageId = await ctx.runMutation(internal.kyc.fileForAdmin, { id: id as Id<"kycSubmissions">, doc });
    } catch {
      return new Response("Not found", { status: 404, headers });
    }
    if (!storageId) return new Response("Not found", { status: 404, headers });
    const blob = await ctx.storage.get(storageId);
    if (!blob) return new Response("Not found", { status: 404, headers });
    return new Response(blob, {
      headers: { ...headers, "Content-Type": blob.type || "application/octet-stream", "Content-Disposition": "inline" },
    });
  }),
});

export default http;
