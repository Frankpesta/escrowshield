import { NextResponse, type NextRequest } from "next/server";
import { COOKIES, COOKIE_MAX_AGE, COOKIE_SECURE, type SessionKind } from "@/lib/auth/config";
import { callConvexAuth, clientIp, originAllowed, verifyTurnstile } from "@/lib/auth/server";

/**
 * Browser-facing auth endpoints. They own cookies, CSRF (Origin) checks and Turnstile,
 * and forward everything else to the Convex /auth/* HTTP actions.
 */

type Json = Record<string, unknown>;
type ConvexResult = { ok: boolean; token?: string; error?: string; [k: string]: unknown };

const err = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

function setSessionCookie(res: NextResponse, kind: SessionKind, token: string) {
  res.cookies.set(COOKIES[kind], token, {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE[kind],
  });
}

function clearSessionCookie(res: NextResponse, kind: SessionKind) {
  res.cookies.set(COOKIES[kind], "", { httpOnly: true, secure: COOKIE_SECURE, sameSite: "lax", path: "/", maxAge: 0 });
}

function deviceId(req: NextRequest, res: NextResponse): string {
  const existing = req.cookies.get(COOKIES.device)?.value;
  if (existing && /^[a-f0-9-]{36}$/.test(existing)) return existing;
  const id = crypto.randomUUID();
  res.cookies.set(COOKIES.device, id, {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE.device,
  });
  return id;
}

/** Strip session tokens before anything reaches the browser. */
function publicResult(r: ConvexResult) {
  const { token: _token, ...rest } = r;
  void _token;
  return rest;
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/auth/[action]">) {
  const { action } = await ctx.params;
  if (!originAllowed(req)) return err("Invalid origin.", 403);

  let body: Json = {};
  try {
    body = (await req.json()) as Json;
  } catch {
    return err("Invalid request.");
  }

  const ip = clientIp(req);
  const userAgent = req.headers.get("user-agent") ?? undefined;
  const res = NextResponse.json({});
  const did = deviceId(req, res);
  const client = { ip, userAgent, deviceId: did };
  const finish = (data: Json, status = 200) => {
    const out = NextResponse.json(data, { status });
    for (const c of res.cookies.getAll()) out.cookies.set(c);
    return out;
  };

  const userToken = req.cookies.get(COOKIES.user)?.value;
  const adminToken = req.cookies.get(COOKIES.admin)?.value;

  switch (action) {
    case "signup": {
      if (!(await verifyTurnstile(body.turnstileToken, ip))) return err("Please complete the security check.");
      const r = await callConvexAuth<ConvexResult>("signup", body, client);
      return finish(publicResult(r));
    }
    case "verify-email": {
      const r = await callConvexAuth<ConvexResult>("verify-email", body, client);
      const out = finish(r.ok ? { ok: true } : { ok: false, error: "That code is incorrect or has expired." });
      if (r.ok && r.token) setSessionCookie(out, "user", r.token);
      return out;
    }
    case "resend-code": {
      await callConvexAuth("resend-code", body, client);
      return finish({ ok: true });
    }
    case "login":
    case "admin-login": {
      const kind: SessionKind = action === "admin-login" ? "admin" : "user";
      let captchaVerified = false;
      if (body.turnstileToken) captchaVerified = await verifyTurnstile(body.turnstileToken, ip);
      else if (!process.env.TURNSTILE_SECRET_KEY) captchaVerified = true;
      const r = await callConvexAuth<ConvexResult>(
        "login",
        { email: body.email, password: body.password, kind },
        { ...client, captchaVerified },
      );
      const out = finish(publicResult(r));
      if (r.ok && r.token) setSessionCookie(out, kind, r.token);
      return out;
    }
    case "logout":
    case "admin-logout": {
      const kind: SessionKind = action === "admin-logout" ? "admin" : "user";
      const token = kind === "admin" ? adminToken : userToken;
      if (token) await callConvexAuth("logout", { token }, client);
      const out = finish({ ok: true });
      clearSessionCookie(out, kind);
      return out;
    }
    case "forgot": {
      if (!(await verifyTurnstile(body.turnstileToken, ip))) return err("Please complete the security check.");
      await callConvexAuth("forgot", { email: body.email }, client);
      return finish({ ok: true });
    }
    case "reset-check":
    case "admin-invite-check": {
      const r = await callConvexAuth<ConvexResult>(action, { token: body.token }, client);
      return finish(r);
    }
    case "reset": {
      const r = await callConvexAuth<ConvexResult>("reset", { token: body.token, password: body.password }, client);
      return finish(publicResult(r));
    }
    case "admin-invite-accept": {
      const r = await callConvexAuth<ConvexResult>(
        "admin-invite-accept",
        { token: body.token, username: body.username, password: body.password },
        client,
      );
      return finish(publicResult(r));
    }
    case "change-password": {
      const kind: SessionKind = body.kind === "admin" ? "admin" : "user";
      const token = kind === "admin" ? adminToken : userToken;
      if (!token) return err("Please sign in again.", 401);
      const r = await callConvexAuth<ConvexResult>(
        "change-password",
        { token, currentPassword: body.currentPassword, newPassword: body.newPassword },
        client,
      );
      const out = finish(publicResult(r));
      if (r.ok && r.token) setSessionCookie(out, kind, r.token);
      return out;
    }
    case "change-email":
    case "confirm-email": {
      if (!userToken) return err("Please sign in again.", 401);
      const r = await callConvexAuth<ConvexResult>(action, { ...body, token: userToken }, client);
      return finish(r);
    }
    default:
      return err("Not found.", 404);
  }
}

/** GET /api/auth/token?kind=user|admin → 5-minute Convex JWT for the current session. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/auth/[action]">) {
  const { action } = await ctx.params;
  if (action !== "token") return err("Not found.", 404);
  // Fetch metadata check: only same-origin scripts may read tokens.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return err("Forbidden.", 403);
  const kind: SessionKind = req.nextUrl.searchParams.get("kind") === "admin" ? "admin" : "user";
  const token = req.cookies.get(COOKIES[kind])?.value;
  if (!token) return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const r = await callConvexAuth<ConvexResult>("token", { token, kind }, { ip: clientIp(req) });
  if (!r.ok) {
    const out = NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
    clearSessionCookie(out, kind);
    return out;
  }
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
