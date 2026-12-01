"use node";
/**
 * Password-handling auth flows. Argon2id via @node-rs/argon2 needs the Node runtime.
 * Every action here is internal and reached only through the /auth/* HTTP routes.
 */
import { createHash } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  normalizeEmail,
  normalizeUsername,
  validateEmail,
  validatePassword,
  validateUsername,
} from "./lib/validation";

// OWASP-recommended Argon2id parameters (19 MiB, t=2, p=1).
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1, algorithm: 2 as const };

let dummyHash: Promise<string> | null = null;
/** Hash used for unknown accounts so login timing doesn't reveal whether an email exists. */
const getDummyHash = () => (dummyHash ??= hash("dummy-password-for-timing", ARGON));

const client = {
  ip: v.optional(v.string()),
  userAgent: v.optional(v.string()),
  deviceId: v.optional(v.string()),
};

/** Have I Been Pwned k-anonymity range check. Fails open on network errors. */
async function isBreached(password: string): Promise<boolean> {
  const sha1 = createHash("sha1").update(password).digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "escrowshield-auth" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const body = await res.text();
    return body.split("\n").some((line) => {
      const [s, count] = line.trim().split(":");
      return s === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

async function checkNewPassword(password: string, ctx: { email?: string; username?: string }) {
  const local = validatePassword(password, ctx);
  if (local) return local;
  if (await isBreached(password)) {
    return "This password has appeared in a data breach. Please choose a different one.";
  }
  return null;
}

type Result = { ok: true; token?: string; [k: string]: unknown } | { ok: false; error: string; [k: string]: unknown };

export const signup = internalAction({
  args: { email: v.string(), username: v.string(), password: v.string(), acceptTerms: v.boolean(), ...client },
  handler: async (ctx, args): Promise<Result> => {
    const email = normalizeEmail(args.email);
    const username = normalizeUsername(args.username);
    if (!args.acceptTerms) return { ok: false, error: "Please accept the terms to continue." };
    const invalid = validateEmail(email) ?? validateUsername(username);
    if (invalid) return { ok: false, error: invalid };
    if (!(await ctx.runMutation(internal.authCore.signupGate, { ip: args.ip }))) {
      return { ok: false, error: "Too many sign-ups from this network. Try again later." };
    }
    const pwError = await checkNewPassword(args.password, { email, username });
    if (pwError) return { ok: false, error: pwError };
    // Usernames are public, so revealing that one is taken is acceptable.
    if (await ctx.runQuery(internal.authCore.usernameTaken, { username })) {
      return { ok: false, error: "That username is taken." };
    }
    const passwordHash = await hash(args.password, ARGON);
    const res = await ctx.runMutation(internal.authCore.createAccount, { email, username, passwordHash });
    if (res.status === "username_taken") return { ok: false, error: "That username is taken." };
    return { ok: true }; // identical whether or not the email already existed
  },
});

export const login = internalAction({
  args: {
    email: v.string(),
    password: v.string(),
    kind: v.union(v.literal("user"), v.literal("admin")),
    captchaVerified: v.boolean(),
    ...client,
  },
  handler: async (ctx, args): Promise<Result> => {
    const email = normalizeEmail(args.email);
    const generic = { ok: false as const, error: "Incorrect email or password." };
    const c = await ctx.runQuery(internal.authCore.loginContext, { email, ip: args.ip, kind: args.kind });
    if (c.blockedUntil) {
      return { ok: false, error: "Too many attempts. Please try again later.", retryAt: c.blockedUntil };
    }
    if (c.captchaRequired && !args.captchaVerified) {
      return { ok: false, error: "Please complete the security check.", captchaRequired: true };
    }
    const valid = c.passwordHash
      ? await verify(c.passwordHash, args.password).catch(() => false)
      : await verify(await getDummyHash(), args.password).catch(() => false);
    if (!valid || !c.allowed || !c.userId) {
      const r = await ctx.runMutation(internal.authCore.recordLoginFailure, {
        email,
        userId: c.userId ?? undefined,
        ip: args.ip,
        userAgent: args.userAgent,
        deviceId: args.deviceId,
      });
      return { ...generic, captchaRequired: r.captchaRequired };
    }
    const { token, emailVerified } = await ctx.runMutation(internal.authCore.completeLogin, {
      userId: c.userId,
      email,
      kind: args.kind,
      ip: args.ip,
      userAgent: args.userAgent,
      deviceId: args.deviceId,
    });
    return { ok: true, token, emailVerified };
  },
});

export const resetPassword = internalAction({
  args: { token: v.string(), password: v.string(), ...client },
  handler: async (ctx, args): Promise<Result> => {
    const peek = await ctx.runMutation(internal.authCore.checkLinkToken, {
      token: args.token,
      purpose: "reset_password",
      consume: false,
    });
    if (!peek?.userId) return { ok: false, error: "This link is invalid or has expired." };
    const pwError = await checkNewPassword(args.password, { email: peek.email, username: peek.username ?? undefined });
    if (pwError) return { ok: false, error: pwError };
    const t = await ctx.runMutation(internal.authCore.checkLinkToken, {
      token: args.token,
      purpose: "reset_password",
      consume: true,
    });
    if (!t?.userId) return { ok: false, error: "This link is invalid or has expired." };
    const passwordHash = await hash(args.password, ARGON);
    await ctx.runMutation(internal.authCore.setPassword, {
      userId: t.userId,
      passwordHash,
      event: "password_reset",
      ip: args.ip,
      userAgent: args.userAgent,
    });
    return { ok: true };
  },
});

export const changePassword = internalAction({
  args: { sessionToken: v.string(), currentPassword: v.string(), newPassword: v.string(), ...client },
  handler: async (ctx, args): Promise<Result> => {
    const c = await ctx.runQuery(internal.authCore.sessionCredentials, { token: args.sessionToken });
    if (!c) return { ok: false, error: "Please sign in again." };
    const valid = await verify(c.passwordHash, args.currentPassword).catch(() => false);
    if (!valid) return { ok: false, error: "Your current password is incorrect." };
    const pwError = await checkNewPassword(args.newPassword, { email: c.email, username: c.username });
    if (pwError) return { ok: false, error: pwError };
    const passwordHash = await hash(args.newPassword, ARGON);
    const r = await ctx.runMutation(internal.authCore.setPassword, {
      userId: c.userId,
      passwordHash,
      keepSessionId: c.sessionId,
      event: "password_change",
      ip: args.ip,
      userAgent: args.userAgent,
    });
    return { ok: true, token: r.token ?? undefined };
  },
});

export const acceptAdminInvite = internalAction({
  args: { token: v.string(), username: v.string(), password: v.string() },
  handler: async (ctx, args): Promise<Result> => {
    const username = normalizeUsername(args.username);
    const bad = validateUsername(username);
    if (bad) return { ok: false, error: bad };
    const peek = await ctx.runMutation(internal.authCore.checkLinkToken, {
      token: args.token,
      purpose: "admin_invite",
      consume: false,
    });
    if (!peek) return { ok: false, error: "This invite is invalid or has expired." };
    const pwError = await checkNewPassword(args.password, { email: peek.email, username });
    if (pwError) return { ok: false, error: pwError };
    const t = await ctx.runMutation(internal.authCore.checkLinkToken, {
      token: args.token,
      purpose: "admin_invite",
      consume: true,
    });
    if (!t) return { ok: false, error: "This invite is invalid or has expired." };
    const passwordHash = await hash(args.password, ARGON);
    const r = await ctx.runMutation(internal.authCore.activateAdmin, {
      email: t.email,
      username,
      passwordHash,
      invitedBy: t.userId ?? undefined,
    });
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  },
});

