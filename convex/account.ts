import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { fail, requireUser } from "./lib/auth";
import { TIME } from "./lib/constants";
import { COUNTRY_CODES } from "./lib/countries";
import { emails } from "./lib/emailTemplates";
import { TERMINAL } from "./lib/transitions";
import { hasAnyBalance } from "./lib/balances";
import { normalizeUsername, validateUsername } from "./lib/validation";
import { claimUpload } from "./lib/files";
import { rateLimit } from "./lib/rateLimit";

/**
 * Account settings (spec §5.8): profile, username (once per 30 days), avatar,
 * anti-phishing code, sessions and login history, and closing the account.
 * Password and email changes go through /api/auth (they need the session cookie).
 */

export const PROFILE = { displayName: 50, bio: 280, usernameCooldown: 30 * TIME.DAY, avatarMax: 2 * 1024 * 1024 } as const;
const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
const RESERVED = new Set(["admin", "administrator", "escrowshield", "escrow", "es_crow", "escrowapp", "support", "help", "system", "root", "security", "staff", "moderator"]);

export const profile = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    return {
      username: user.username,
      displayName: user.displayName ?? "",
      country: user.country ?? "",
      bio: user.bio ?? "",
      avatarUrl: user.avatarStorageId ? await ctx.storage.getUrl(user.avatarStorageId) : null,
      antiPhishingCode: user.antiPhishingCode ?? "",
      // Only set while the 30-day cooldown is running.
      usernameChangeAvailableAt:
        user.usernameChangedAt && user.usernameChangedAt + PROFILE.usernameCooldown > Date.now() ? user.usernameChangedAt + PROFILE.usernameCooldown : null,
    };
  },
});

export const updateProfile = mutation({
  args: { displayName: v.string(), country: v.string(), bio: v.string() },
  handler: async (ctx, a) => {
    const { user } = await requireUser(ctx);
    const displayName = a.displayName.trim().replace(/\s+/g, " ");
    const bio = a.bio.trim();
    const country = a.country.trim().toUpperCase();
    if (displayName.length > PROFILE.displayName) fail("INVALID", `Keep your display name under ${PROFILE.displayName} characters.`);
    if (/[<>]/.test(displayName)) fail("INVALID", "Display names can't contain < or >.");
    if (bio.length > PROFILE.bio) fail("INVALID", `Keep your bio under ${PROFILE.bio} characters.`);
    if (country && !(COUNTRY_CODES as readonly string[]).includes(country)) fail("INVALID", "Choose a country from the list.");
    await ctx.db.patch(user._id, {
      displayName: displayName || undefined,
      bio: bio || undefined,
      country: country || undefined,
      updatedAt: Date.now(),
    });
  },
});

export const changeUsername = mutation({
  args: { username: v.string() },
  handler: async (ctx, a) => {
    const { user } = await requireUser(ctx);
    const username = normalizeUsername(a.username);
    if (username === user.username) return;
    const bad = validateUsername(username);
    if (bad) fail("INVALID", bad);
    if (RESERVED.has(username)) fail("TAKEN", "That username isn't available.");
    const now = Date.now();
    if (user.usernameChangedAt && now < user.usernameChangedAt + PROFILE.usernameCooldown) {
      const date = new Date(user.usernameChangedAt + PROFILE.usernameCooldown).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
      fail("COOLDOWN", `You can change your username once every 30 days. Next change: ${date}.`);
    }
    const taken = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();
    if (taken) fail("TAKEN", "That username is taken.");
    await ctx.db.patch(user._id, { username, usernameChangedAt: now, updatedAt: now });
    await ctx.db.insert("auditLog", {
      actorType: "user",
      actorId: user._id,
      action: "user.username_changed",
      entityType: "user",
      entityId: user._id,
      before: { username: user.username },
      after: { username },
      at: now,
    });
  },
});

export const avatarUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    await rateLimit(ctx, "avatar", user._id);
    return await ctx.storage.generateUploadUrl();
  },
});

/** The browser re-encodes the picture to a 256 px square first, which also drops EXIF data. */
export const setAvatar = mutation({
  args: { storageId: v.union(v.id("_storage"), v.null()) },
  handler: async (ctx, { storageId }) => {
    const { user } = await requireUser(ctx);
    if (storageId) {
      const meta = await claimUpload(ctx, user, storageId);
      if (!AVATAR_TYPES.includes(meta.contentType ?? "") || meta.size > PROFILE.avatarMax) {
        await ctx.storage.delete(storageId);
        fail("INVALID_FILE", "Use a JPG, PNG or WebP image under 2 MB.");
      }
    }
    if (user.avatarStorageId && user.avatarStorageId !== storageId) await ctx.storage.delete(user.avatarStorageId);
    await ctx.db.patch(user._id, { avatarStorageId: storageId ?? undefined, updatedAt: Date.now() });
  },
});

export const setAntiPhishingCode = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const { user } = await requireUser(ctx);
    const c = code.trim();
    if (c && !/^[A-Za-z0-9 _-]{4,20}$/.test(c)) fail("INVALID", "Use 4–20 letters, numbers, spaces, dashes or underscores.");
    await ctx.db.patch(user._id, { antiPhishingCode: c || undefined, updatedAt: Date.now() });
  },
});

// ───────────────────────── Sessions & login history ─────────────────────────

/** Rough "Chrome on Windows" label from a user agent string. */
function device(ua: string | undefined) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export const security = query({
  args: {},
  handler: async (ctx) => {
    const { user, session } = await requireUser(ctx);
    const now = Date.now();
    const active = (
      await ctx.db
        .query("authSessions")
        .withIndex("by_user_state", (q) => q.eq("userId", user._id).eq("state", "active"))
        .collect()
    ).filter((s) => s.kind === session.kind && s.idleExpiresAt > now && s.absoluteExpiresAt > now);
    const log = await ctx.db
      .query("sessionsLog")
      .withIndex("by_user_at", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(20);
    const cred = await ctx.db
      .query("credentials")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    return {
      passwordUpdatedAt: cred?.passwordUpdatedAt ?? null,
      sessions: active
        .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
        .map((s) => ({ id: s._id, device: device(s.userAgent), ip: s.ip ?? null, lastSeenAt: s.lastSeenAt, createdAt: s.createdAt, current: s._id === session._id })),
      history: log.map((l) => ({ id: l._id, event: l.event, device: device(l.userAgent), ip: l.ip ?? null, at: l.at })),
    };
  },
});

export const revokeSession = mutation({
  args: { id: v.id("authSessions") },
  handler: async (ctx, { id }) => {
    const { user, session } = await requireUser(ctx);
    const s = await ctx.db.get(id);
    if (!s || s.userId !== user._id || s.state !== "active") fail("NOT_FOUND", "Session not found.");
    if (s._id === session._id) fail("INVALID", "Use Sign out to end this session.");
    await ctx.db.patch(id, { state: "revoked", revokedAt: Date.now(), revokedReason: "user_revoked" });
  },
});

export const revokeOtherSessions = mutation({
  args: {},
  handler: async (ctx) => {
    const { user, session } = await requireUser(ctx);
    const active = await ctx.db
      .query("authSessions")
      .withIndex("by_user_state", (q) => q.eq("userId", user._id).eq("state", "active"))
      .collect();
    const now = Date.now();
    let n = 0;
    for (const s of active) {
      if (s._id === session._id || s.kind !== session.kind) continue;
      await ctx.db.patch(s._id, { state: "revoked", revokedAt: now, revokedReason: "user_revoked_all" });
      n++;
    }
    return n;
  },
});

// ───────────────────────── Close account ─────────────────────────

/** Deals that block closing: anything the user is a party to that isn't finished. Drafts are deleted. */
async function openDeals(ctx: Parameters<typeof requireUser>[0], userId: Id<"users">) {
  const mine = [
    ...(await ctx.db.query("transactions").withIndex("by_buyer_status", (q) => q.eq("buyerId", userId)).collect()),
    ...(await ctx.db.query("transactions").withIndex("by_seller_status", (q) => q.eq("sellerId", userId)).collect()),
    ...(await ctx.db.query("transactions").withIndex("by_creator", (q) => q.eq("creatorId", userId)).collect()),
  ];
  const seen = new Set<string>();
  return mine.filter((t) => {
    if (seen.has(t._id)) return false;
    seen.add(t._id);
    return t.status !== "draft" && !TERMINAL.includes(t.status);
  });
}

export const closeCheck = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    const open = await openDeals(ctx, user._id);
    const balance = await hasAnyBalance(ctx, user._id);
    return { hasBalance: balance, canClose: open.length === 0 && !balance, openDeals: open.slice(0, 5).map((t) => ({ id: t._id, ref: t.ref, title: t.title })) , openCount: open.length };
  },
});

/**
 * Closes the account (§5.8): only with no deal in progress. Personal profile data is removed
 * and the email and username are released; KYC records and completed deals are kept as the
 * privacy policy requires for legal record-keeping.
 */
export const close = mutation({
  args: { confirm: v.string() },
  handler: async (ctx, { confirm }) => {
    const { user } = await requireUser(ctx);
    if (user.isAdminAccount) fail("FORBIDDEN", "Admin accounts are removed from Admin team.");
    if (confirm.trim().toLowerCase() !== user.username) fail("INVALID", "Type your username to confirm.");
    const open = await openDeals(ctx, user._id);
    if (open.length) fail("OPEN_DEALS", `Finish or cancel your ${open.length === 1 ? "deal" : `${open.length} deals`} in progress first.`);
    if (await hasAnyBalance(ctx, user._id)) fail("HAS_BALANCE", "Withdraw your balance first. Your account can be closed once it's empty and no withdrawal is waiting.");
    const now = Date.now();

    const drafts = (await ctx.db.query("transactions").withIndex("by_creator", (q) => q.eq("creatorId", user._id)).collect()).filter((t) => t.status === "draft");
    for (const d of drafts) await ctx.db.delete(d._id);
    for (const w of await ctx.db.query("payoutWallets").withIndex("by_user", (q) => q.eq("userId", user._id)).collect()) {
      if (w.status === "active") await ctx.db.patch(w._id, { status: "removed" });
    }
    for (const s of await ctx.db.query("authSessions").withIndex("by_user_state", (q) => q.eq("userId", user._id).eq("state", "active")).collect()) {
      await ctx.db.patch(s._id, { state: "revoked", revokedAt: now, revokedReason: "account_closed" });
    }
    if (user.avatarStorageId) await ctx.storage.delete(user.avatarStorageId);

    const tag = user._id.slice(-10);
    await ctx.db.patch(user._id, {
      email: `closed+${tag}@closed.invalid`,
      username: `closed_${tag}`.slice(0, 20),
      displayName: undefined,
      bio: undefined,
      avatarStorageId: undefined,
      antiPhishingCode: undefined,
      deletedAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("auditLog", {
      actorType: "user",
      actorId: user._id,
      action: "user.account_closed",
      entityType: "user",
      entityId: user._id,
      before: { email: user.email, username: user.username },
      at: now,
    });
    const mail = emails.txUpdate(
      "Your account is closed",
      "Your Es-crow account was closed at your request. If this wasn't you, contact support straight away.",
      `${process.env.APP_URL ?? "http://localhost:3000"}/contact`,
      user.antiPhishingCode,
    );
    await ctx.scheduler.runAfter(0, internal.email.send, { to: user.email, ...mail });
  },
});
