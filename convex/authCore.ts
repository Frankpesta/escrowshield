/**
 * Core auth state (V8 runtime). Password hashing lives in authNode.ts ("use node").
 * Everything here is internal: only the /auth/* HTTP actions (guarded by the
 * internal secret) and other server functions can call it.
 */
import { v } from "convex/values";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { generateNumericCode, generateToken, hashToken, safeEqual } from "./lib/crypto";
import { JWT_AUDIENCE, LIMITS, SESSION, TIME } from "./lib/constants";
import * as throttle from "./lib/throttle";
import { emails } from "./lib/emailTemplates";
import { alertAdmins } from "./lib/notify";

const kindV = v.union(v.literal("user"), v.literal("admin"));
const clientV = {
  ip: v.optional(v.string()),
  userAgent: v.optional(v.string()),
  deviceId: v.optional(v.string()),
};

const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

// ───────────────────────── helpers ─────────────────────────

async function userByEmail(ctx: MutationCtx, email: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", email))
    .unique();
}

async function sendEmail(ctx: MutationCtx, to: string, mail: { subject: string; text: string; html: string }) {
  await ctx.scheduler.runAfter(0, internal.email.send, { to, ...mail });
}

async function createSession(
  ctx: MutationCtx,
  userId: Id<"users">,
  kind: "user" | "admin",
  client: { ip?: string; userAgent?: string; deviceId?: string },
) {
  const token = generateToken();
  const now = Date.now();
  const rules = SESSION[kind];
  await ctx.db.insert("authSessions", {
    userId,
    tokenHash: hashToken(token),
    kind,
    state: "active",
    createdAt: now,
    lastSeenAt: now,
    idleExpiresAt: now + rules.idle,
    absoluteExpiresAt: now + rules.absolute,
    ...client,
  });
  await ctx.db.insert("sessionsLog", { userId, event: "login", ...client, at: now });
  return token;
}

async function revokeAll(ctx: MutationCtx, userId: Id<"users">, reason: string, exceptId?: Id<"authSessions">) {
  const active = await ctx.db
    .query("authSessions")
    .withIndex("by_user_state", (q) => q.eq("userId", userId).eq("state", "active"))
    .collect();
  const now = Date.now();
  for (const s of active) {
    if (s._id === exceptId) continue;
    await ctx.db.patch(s._id, { state: "revoked", revokedAt: now, revokedReason: reason });
  }
}

async function sessionByToken(ctx: MutationCtx, token: string) {
  const session = await ctx.db
    .query("authSessions")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", hashToken(token)))
    .unique();
  const now = Date.now();
  if (!session || session.state !== "active" || session.idleExpiresAt < now || session.absoluteExpiresAt < now) {
    return null;
  }
  return session;
}

/** Issue a 6-digit code (verify_email / change_email), enforcing 3 sends per 15 min per email. */
async function issueCode(
  ctx: MutationCtx,
  purpose: "verify_email" | "change_email",
  email: string,
  userId: Id<"users">,
): Promise<string | null> {
  const ok = await throttle.consume(ctx, `code:${email}`, LIMITS.emailCode.sends, LIMITS.emailCode.sendWindow);
  if (!ok) return null;
  // Invalidate previous unused codes for this email+purpose.
  const old = await ctx.db
    .query("authTokens")
    .withIndex("by_email_purpose", (q) => q.eq("email", email).eq("purpose", purpose))
    .collect();
  const now = Date.now();
  for (const t of old) if (!t.usedAt) await ctx.db.patch(t._id, { usedAt: now });
  const code = generateNumericCode(6);
  await ctx.db.insert("authTokens", {
    purpose,
    userId,
    email,
    tokenHash: hashToken(`${purpose}:${email}:${code}`),
    attempts: 0,
    expiresAt: now + LIMITS.emailCode.ttl,
    createdAt: now,
  });
  return code;
}

/** Check a 6-digit code against the latest live token for email+purpose (5 attempts). */
async function checkCode(
  ctx: MutationCtx,
  purpose: "verify_email" | "change_email",
  email: string,
  code: string,
): Promise<Doc<"authTokens"> | null> {
  const tokens = await ctx.db
    .query("authTokens")
    .withIndex("by_email_purpose", (q) => q.eq("email", email).eq("purpose", purpose))
    .order("desc")
    .take(1);
  const t = tokens[0];
  const now = Date.now();
  if (!t || t.usedAt || t.expiresAt < now || t.attempts >= LIMITS.emailCode.attempts) return null;
  const match = safeEqual(t.tokenHash, hashToken(`${purpose}:${email}:${code.trim()}`));
  if (!match) {
    await ctx.db.patch(t._id, { attempts: t.attempts + 1 });
    return null;
  }
  await ctx.db.patch(t._id, { usedAt: now });
  return t;
}

// ───────────────────────── sign up & verify ─────────────────────────

export const signupGate = internalMutation({
  args: { ip: v.optional(v.string()) },
  handler: async (ctx, { ip }) => {
    if (!ip) return true;
    return await throttle.consume(ctx, `signup:ip:${ip}`, LIMITS.signupPerIp.max, LIMITS.signupPerIp.window);
  },
});

export const usernameTaken = internalQuery({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    const u = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();
    return !!u;
  },
});

/** Creates the unverified account and sends the code; if the email exists, alerts the owner instead. */
export const createAccount = internalMutation({
  args: { email: v.string(), username: v.string(), passwordHash: v.string() },
  handler: async (ctx, { email, username, passwordHash }) => {
    const existing = await userByEmail(ctx, email);
    if (existing) {
      const ok = await throttle.consume(ctx, `code:${email}`, LIMITS.emailCode.sends, LIMITS.emailCode.sendWindow);
      if (ok) await sendEmail(ctx, email, emails.signupAttemptExisting(`${appUrl()}/login`, existing.antiPhishingCode));
      return { status: "ok" as const };
    }
    const taken = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();
    if (taken) return { status: "username_taken" as const };
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email,
      username,
      status: "active",
      tier: 0,
      riskScore: 0,
      completedCount: 0,
      ratingAvg: 0,
      ratingCount: 0,
      kycStatus: "none",
      isAdminAccount: false,
      updatedAt: now,
    });
    await ctx.db.insert("credentials", { userId, passwordHash, passwordUpdatedAt: now });
    const code = await issueCode(ctx, "verify_email", email, userId);
    if (code) await sendEmail(ctx, email, emails.verifyCode(code));
    return { status: "ok" as const };
  },
});

export const resendVerification = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await userByEmail(ctx, email);
    if (!user || user.emailVerifiedAt) return; // same response either way
    const code = await issueCode(ctx, "verify_email", email, user._id);
    if (code) await sendEmail(ctx, email, emails.verifyCode(code, user.antiPhishingCode));
  },
});

/** A correct code verifies the email and starts a user session. */
export const verifyEmail = internalMutation({
  args: { email: v.string(), code: v.string(), ...clientV },
  handler: async (ctx, { email, code, ...client }) => {
    const t = await checkCode(ctx, "verify_email", email, code);
    if (!t || !t.userId) return { ok: false as const };
    const user = await ctx.db.get(t.userId);
    if (!user || user.email !== email) return { ok: false as const };
    if (!user.emailVerifiedAt) await ctx.db.patch(user._id, { emailVerifiedAt: Date.now(), updatedAt: Date.now() });
    const token = await createSession(ctx, user._id, "user", client);
    return { ok: true as const, token };
  },
});

// ───────────────────────── log in ─────────────────────────

/** Throttle state + credentials for a login attempt. Called by the Node login action. */
export const loginContext = internalQuery({
  args: { email: v.string(), ip: v.optional(v.string()), kind: kindV },
  handler: async (ctx, { email, ip, kind }) => {
    const now = Date.now();
    const ipBlocked = ip ? await throttle.lockedUntil(ctx, `login:iph:${ip}`, now) : null;
    const accountLocked = await throttle.lockedUntil(ctx, `login:email:${email}`, now);
    const emailFails = await throttle.countIn(ctx, `login:email:${email}`, LIMITS.loginAccount.window, now);
    const ipFails = ip ? await throttle.countIn(ctx, `login:ip:${ip}`, LIMITS.loginIpCaptcha.window, now) : 0;
    const captchaRequired = emailFails >= LIMITS.captchaAfterFailures || ipFails >= LIMITS.loginIpCaptcha.max;

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    let passwordHash: string | null = null;
    let allowed = false;
    if (user && !user.deletedAt) {
      const cred = await ctx.db
        .query("credentials")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .unique();
      passwordHash = cred?.passwordHash ?? null;
      if (kind === "admin") {
        const admin = await ctx.db
          .query("admins")
          .withIndex("by_userId", (q) => q.eq("userId", user._id))
          .unique();
        const ipOk = !admin?.ipAllowlist.length || (ip !== undefined && admin.ipAllowlist.includes(ip));
        allowed = !!admin?.active && user.isAdminAccount && ipOk;
      } else {
        allowed = !user.isAdminAccount && user.status !== "banned";
      }
    }
    return {
      blockedUntil: ipBlocked ?? accountLocked,
      captchaRequired,
      userId: user?._id ?? null,
      passwordHash,
      allowed,
    };
  },
});

export const recordLoginFailure = internalMutation({
  args: { email: v.string(), userId: v.optional(v.id("users")), ...clientV },
  handler: async (ctx, { email, userId, ...client }) => {
    const now = Date.now();
    if (client.ip) {
      await throttle.hit(ctx, `login:ip:${client.ip}`, LIMITS.loginIpCaptcha.window, now);
      const hourly = await throttle.hit(ctx, `login:iph:${client.ip}`, LIMITS.loginIpBlock.window, now);
      if (hourly >= LIMITS.loginIpBlock.max) await throttle.lock(ctx, `login:iph:${client.ip}`, LIMITS.loginIpBlock.block);
    }
    const fails = await throttle.hit(ctx, `login:email:${email}`, LIMITS.loginAccount.window, now);
    if (userId) await ctx.db.insert("sessionsLog", { userId, event: "failed_login", ...client, at: now });
    if (fails >= LIMITS.loginAccount.max) {
      const ms = await throttle.lock(ctx, `login:email:${email}`, LIMITS.loginAccount.baseLock, {
        doubling: true,
        maxMs: LIMITS.loginAccount.maxLock,
      });
      if (userId) {
        const user = await ctx.db.get(userId);
        await ctx.db.insert("sessionsLog", { userId, event: "locked", ...client, at: now });
        if (user) await sendEmail(ctx, user.email, emails.accountLocked(Math.round(ms / TIME.MINUTE), user.antiPhishingCode));
      }
      return { locked: true, captchaRequired: true };
    }
    return { locked: false, captchaRequired: fails >= LIMITS.captchaAfterFailures };
  },
});

export const completeLogin = internalMutation({
  args: { userId: v.id("users"), email: v.string(), kind: kindV, ...clientV },
  handler: async (ctx, { userId, email, kind, ...client }) => {
    await throttle.reset(ctx, `login:email:${email}`);
    const user = await ctx.db.get(userId);
    const token = await createSession(ctx, userId, kind, client);
    // Alert all admins when an admin signs in from an IP not seen before.
    if (kind === "admin" && client.ip) {
      const seen = await ctx.db
        .query("authSessions")
        .withIndex("by_user_state", (q) => q.eq("userId", userId))
        .filter((q) => q.eq(q.field("ip"), client.ip))
        .take(2);
      if (seen.length <= 1) {
        await ctx.db.insert("auditLog", {
          actorType: "admin",
          actorId: userId,
          action: "admin.login_new_ip",
          entityType: "user",
          entityId: userId,
          ip: client.ip,
          at: Date.now(),
        });
        await alertAdmins(ctx, {
          kind: "admin_new_ip",
          title: "Admin sign-in from a new IP",
          body: `@${user?.username ?? "an admin"} signed in to the admin console from ${client.ip}, an address not seen before. If this wasn't expected, revoke their access in Admin team.`,
          link: "/admin/audit",
        });
      }
    }
    return { token, emailVerified: !!user?.emailVerifiedAt };
  },
});

// ───────────────────────── sessions & tokens ─────────────────────────

export const logout = internalMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const s = await ctx.db
      .query("authSessions")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", hashToken(token)))
      .unique();
    if (s && s.state === "active") {
      const now = Date.now();
      await ctx.db.patch(s._id, { state: "revoked", revokedAt: now, revokedReason: "logout" });
      await ctx.db.insert("sessionsLog", { userId: s.userId, event: "logout", ip: s.ip, at: now });
    }
  },
});

/**
 * Validate a session token, slide its idle expiry (at most every 5 minutes),
 * and sign a 5-minute ES256 JWT for the Convex client.
 */
export const mintToken = internalMutation({
  args: { token: v.string(), kind: kindV },
  handler: async (ctx, { token, kind }) => {
    const session = await sessionByToken(ctx, token);
    if (!session || session.kind !== kind) return null;
    const user = await ctx.db.get(session.userId);
    if (!user || user.deletedAt || user.status === "banned") return null;
    if (kind === "admin") {
      const admin = await ctx.db
        .query("admins")
        .withIndex("by_userId", (q) => q.eq("userId", user._id))
        .unique();
      if (!admin?.active) return null;
    }
    const now = Date.now();
    if (now - session.lastSeenAt > SESSION.touchEvery) {
      await ctx.db.patch(session._id, {
        lastSeenAt: now,
        idleExpiresAt: Math.min(now + SESSION[kind].idle, session.absoluteExpiresAt),
      });
    }
    const jwt = await ctx.auth.signJwt({
      claims: { aud: JWT_AUDIENCE, sub: user._id, sid: session._id, role: kind },
      expiresInSeconds: SESSION.jwtSeconds,
    });
    return {
      jwt,
      expiresAt: now + SESSION.jwtSeconds * 1000,
      user: { id: user._id, username: user.username, emailVerified: !!user.emailVerifiedAt, kycStatus: user.kycStatus },
    };
  },
});

/** Session → user + password hash, for change-password in the Node action. */
export const sessionCredentials = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const session = await ctx.db
      .query("authSessions")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", hashToken(token)))
      .unique();
    const now = Date.now();
    if (!session || session.state !== "active" || session.idleExpiresAt < now || session.absoluteExpiresAt < now) {
      return null;
    }
    const user = await ctx.db.get(session.userId);
    const cred = await ctx.db
      .query("credentials")
      .withIndex("by_user", (q) => q.eq("userId", session.userId))
      .unique();
    if (!user || !cred) return null;
    return { userId: user._id, sessionId: session._id, email: user.email, username: user.username, passwordHash: cred.passwordHash };
  },
});

/** Replace the password hash; revokes sessions (all, or all but `keepSessionId`) and emails the user. */
export const setPassword = internalMutation({
  args: {
    userId: v.id("users"),
    passwordHash: v.string(),
    keepSessionId: v.optional(v.id("authSessions")),
    event: v.union(v.literal("password_reset"), v.literal("password_change")),
    ...clientV,
  },
  handler: async (ctx, { userId, passwordHash, keepSessionId, event, ...client }) => {
    const now = Date.now();
    const cred = await ctx.db
      .query("credentials")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (cred) await ctx.db.patch(cred._id, { passwordHash, passwordUpdatedAt: now });
    else await ctx.db.insert("credentials", { userId, passwordHash, passwordUpdatedAt: now });
    await revokeAll(ctx, userId, event, keepSessionId);
    await ctx.db.insert("sessionsLog", { userId, event, ...client, at: now });
    const user = await ctx.db.get(userId);
    if (user) await sendEmail(ctx, user.email, emails.passwordChanged(user.antiPhishingCode));
    // A fresh session replaces the kept one (token rotation on password change).
    if (keepSessionId) {
      const kept = await ctx.db.get(keepSessionId);
      if (kept) {
        await ctx.db.patch(keepSessionId, { state: "revoked", revokedAt: now, revokedReason: "rotated" });
        return { token: await createSession(ctx, userId, kept.kind, client) };
      }
    }
    return { token: null };
  },
});

// ───────────────────────── password reset ─────────────────────────

export const requestReset = internalMutation({
  args: { email: v.string(), ip: v.optional(v.string()) },
  handler: async (ctx, { email, ip }) => {
    if (ip && !(await throttle.consume(ctx, `reset:ip:${ip}`, LIMITS.resetPerIp.max, LIMITS.resetPerIp.window))) return;
    if (!(await throttle.consume(ctx, `reset:email:${email}`, LIMITS.resetPerEmail.max, LIMITS.resetPerEmail.window))) return;
    const user = await userByEmail(ctx, email);
    if (!user || user.deletedAt) return;
    const token = generateToken();
    const now = Date.now();
    await ctx.db.insert("authTokens", {
      purpose: "reset_password",
      userId: user._id,
      email,
      tokenHash: hashToken(token),
      attempts: 0,
      expiresAt: now + LIMITS.resetTtl,
      createdAt: now,
    });
    const kind = user.isAdminAccount ? "admin/" : "";
    await sendEmail(ctx, email, emails.resetLink(`${appUrl()}/${kind}reset-password/${token}`, user.antiPhishingCode));
  },
});

/** Validate (and optionally consume) a single-use link token. */
export const checkLinkToken = internalMutation({
  args: {
    token: v.string(),
    purpose: v.union(v.literal("reset_password"), v.literal("admin_invite")),
    consume: v.boolean(),
  },
  handler: async (ctx, { token, purpose, consume }) => {
    const t = await ctx.db
      .query("authTokens")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", hashToken(token)))
      .unique();
    if (!t || t.purpose !== purpose || t.usedAt || t.expiresAt < Date.now()) return null;
    if (consume) await ctx.db.patch(t._id, { usedAt: Date.now() });
    const user = t.userId ? await ctx.db.get(t.userId) : null;
    return { userId: t.userId ?? null, email: t.email, username: user?.username ?? null };
  },
});

// ───────────────────────── change email ─────────────────────────

export const startEmailChange = internalMutation({
  args: { token: v.string(), newEmail: v.string() },
  handler: async (ctx, { token, newEmail }) => {
    const session = await sessionByToken(ctx, token);
    if (!session) return { ok: false as const, error: "unauthenticated" };
    const user = await ctx.db.get(session.userId);
    if (!user) return { ok: false as const, error: "unauthenticated" };
    // Do not reveal whether the new address is registered; silently skip if taken.
    if (!(await userByEmail(ctx, newEmail))) {
      const code = await issueCode(ctx, "change_email", newEmail, user._id);
      if (code) {
        await sendEmail(ctx, newEmail, emails.emailChangeCode(code, user.antiPhishingCode));
        await sendEmail(ctx, user.email, emails.emailChangeAlert(newEmail, user.antiPhishingCode));
      }
    }
    return { ok: true as const };
  },
});

export const confirmEmailChange = internalMutation({
  args: { token: v.string(), newEmail: v.string(), code: v.string() },
  handler: async (ctx, { token, newEmail, code }) => {
    const session = await sessionByToken(ctx, token);
    if (!session) return { ok: false as const };
    const t = await checkCode(ctx, "change_email", newEmail, code);
    if (!t || t.userId !== session.userId) return { ok: false as const };
    if (await userByEmail(ctx, newEmail)) return { ok: false as const };
    const user = await ctx.db.get(session.userId);
    await ctx.db.patch(session.userId, { email: newEmail, emailVerifiedAt: Date.now(), updatedAt: Date.now() });
    await ctx.db.insert("auditLog", {
      actorType: "user",
      actorId: session.userId,
      action: "user.email_changed",
      entityType: "user",
      entityId: session.userId,
      before: { email: user?.email },
      after: { email: newEmail },
      at: Date.now(),
    });
    return { ok: true as const };
  },
});

// ───────────────────────── admin accounts ─────────────────────────

/** Create an admin invite and email the link. Shared by admin.team.invite (M7) and the seed script. */
export async function createAdminInviteImpl(ctx: MutationCtx, email: string, invitedBy?: Id<"users">) {
  const token = generateToken();
  const now = Date.now();
  await ctx.db.insert("authTokens", {
    purpose: "admin_invite",
    email,
    tokenHash: hashToken(token),
    attempts: 0,
    expiresAt: now + LIMITS.adminInviteTtl,
    createdAt: now,
    userId: invitedBy,
  });
  const url = `${appUrl()}/admin/invite/${token}`;
  await sendEmail(ctx, email, emails.adminInvite(url));
  return { url };
}

/** Activate an admin account from an invite (token already validated + consumed by the Node action). */
export const activateAdmin = internalMutation({
  args: { email: v.string(), username: v.string(), passwordHash: v.string(), invitedBy: v.optional(v.id("users")) },
  handler: async (ctx, { email, username, passwordHash, invitedBy }) => {
    if (await userByEmail(ctx, email)) return { ok: false as const, error: "An account with this email already exists." };
    const taken = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();
    if (taken) return { ok: false as const, error: "That username is taken." };
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email,
      emailVerifiedAt: now,
      username,
      status: "active",
      tier: 0,
      riskScore: 0,
      completedCount: 0,
      ratingAvg: 0,
      ratingCount: 0,
      kycStatus: "none",
      isAdminAccount: true,
      updatedAt: now,
    });
    await ctx.db.insert("credentials", { userId, passwordHash, passwordUpdatedAt: now });
    await ctx.db.insert("admins", { userId, active: true, ipAllowlist: [], linkedUserIds: [], invitedBy, createdAt: now });
    await ctx.db.insert("auditLog", {
      actorType: "system",
      action: "admin.activated",
      entityType: "user",
      entityId: userId,
      after: { email, username, invitedBy },
      at: now,
    });
    return { ok: true as const };
  },
});
