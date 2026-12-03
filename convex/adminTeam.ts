import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { EMAIL_RE } from "./lib/constants";
import { createAdminInviteImpl } from "./authCore";
import { normalizeEmail, normalizeUsername } from "./lib/validation";

/**
 * Admin team (spec §6, plan M7). Admin accounts are separate from user accounts; an admin's own
 * user accounts are "linked" so they can never act on their own deals, KYC or tier.
 */

const IP_RE = /^(\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]{2,39}$/i;

export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireAdmin(ctx);
    const now = Date.now();
    const rows = [];
    for (const a of await ctx.db.query("admins").collect()) {
      const u = await ctx.db.get(a.userId);
      if (!u) continue;
      const lastLogin = await ctx.db
        .query("sessionsLog")
        .withIndex("by_user_at", (q) => q.eq("userId", u._id))
        .order("desc")
        .filter((q) => q.eq(q.field("event"), "login"))
        .first();
      const linked = [];
      for (const id of a.linkedUserIds) {
        const l = await ctx.db.get(id);
        if (l) linked.push({ id: l._id, username: l.username });
      }
      rows.push({
        id: a._id,
        userId: u._id,
        username: u.username,
        email: u.email,
        active: a.active,
        isMe: u._id === me.user._id,
        ipAllowlist: a.ipAllowlist,
        linked,
        lastLoginAt: lastLogin?.at ?? null,
        lastLoginIp: lastLogin?.ip ?? null,
        createdAt: a.createdAt,
      });
    }
    const invites = (await ctx.db.query("authTokens").collect())
      .filter((t) => t.purpose === "admin_invite" && !t.usedAt && t.expiresAt > now)
      .map((t) => ({ id: t._id, email: t.email, expiresAt: t.expiresAt, createdAt: t.createdAt }));
    return { admins: rows.sort((x, y) => Number(y.active) - Number(x.active) || x.createdAt - y.createdAt), invites };
  },
});

export const invite = mutation({
  args: { email: v.string(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const email = normalizeEmail(a.email);
    if (!EMAIL_RE.test(email)) fail("INVALID", "Enter a valid email address.");
    if (await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", email)).unique()) {
      fail("INVALID", "That email already has an account. Admin accounts need their own email address, separate from any user account.");
    }
    const now = Date.now();
    for (const t of await ctx.db.query("authTokens").withIndex("by_email_purpose", (q) => q.eq("email", email).eq("purpose", "admin_invite")).collect()) {
      if (!t.usedAt && t.expiresAt > now) await ctx.db.patch(t._id, { expiresAt: now });
    }
    await createAdminInviteImpl(ctx, email, admin.user._id);
    await audit(ctx, admin, { action: "admin.invite", entityType: "adminInvite", entityId: email, reason });
  },
});

export const revokeInvite = mutation({
  args: { id: v.id("authTokens") },
  handler: async (ctx, { id }) => {
    const admin = await requireAdmin(ctx);
    const t = await ctx.db.get(id);
    if (!t || t.purpose !== "admin_invite" || t.usedAt) fail("NOT_FOUND", "Invite not found.");
    await ctx.db.patch(id, { expiresAt: Date.now() });
    await audit(ctx, admin, { action: "admin.invite_revoked", entityType: "adminInvite", entityId: t.email });
  },
});

export const setActive = mutation({
  args: { id: v.id("admins"), active: v.boolean(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const target = await ctx.db.get(a.id);
    if (!target) fail("NOT_FOUND", "Admin not found.");
    if (target.userId === admin.user._id) fail("INVALID", "You can't deactivate yourself. Ask another admin.");
    if (target.active === a.active) return;
    if (!a.active) {
      const others = (await ctx.db.query("admins").collect()).filter((x) => x.active && x._id !== target._id);
      if (others.length === 0) fail("INVALID", "At least one admin must stay active.");
      const now = Date.now();
      for (const s of await ctx.db.query("authSessions").withIndex("by_user_state", (q) => q.eq("userId", target.userId).eq("state", "active")).collect()) {
        await ctx.db.patch(s._id, { state: "revoked", revokedAt: now, revokedReason: "admin_deactivated" });
      }
    }
    await ctx.db.patch(target._id, { active: a.active });
    await audit(ctx, admin, { action: a.active ? "admin.reactivate" : "admin.deactivate", entityType: "admin", entityId: target._id, before: { active: target.active }, after: { active: a.active }, reason });
  },
});

/** Empty list = sign-in from any IP. Saving a list that excludes your current IP is refused. */
export const setIpAllowlist = mutation({
  args: { id: v.id("admins"), ips: v.array(v.string()), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const target = await ctx.db.get(a.id);
    if (!target) fail("NOT_FOUND", "Admin not found.");
    const ips = [...new Set(a.ips.map((s) => s.trim()).filter(Boolean))];
    if (ips.length > 20) fail("INVALID", "Add at most 20 IP addresses.");
    const bad = ips.find((ip) => !IP_RE.test(ip));
    if (bad) fail("INVALID", `"${bad}" isn't an IP address.`);
    if (target.userId === admin.user._id && ips.length && admin.session.ip && !ips.includes(admin.session.ip)) {
      fail("INVALID", `Your current IP (${admin.session.ip}) isn't in the list, so you'd be locked out. Add it first.`);
    }
    await ctx.db.patch(target._id, { ipAllowlist: ips });
    await audit(ctx, admin, { action: "admin.ip_allowlist", entityType: "admin", entityId: target._id, before: target.ipAllowlist, after: ips, reason });
  },
});

export const linkAccount = mutation({
  args: { id: v.id("admins"), account: v.string(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const target = await ctx.db.get(a.id);
    if (!target) fail("NOT_FOUND", "Admin not found.");
    const key = a.account.trim().replace(/^@/, "");
    const u = key.includes("@")
      ? await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", normalizeEmail(key))).unique()
      : await ctx.db.query("users").withIndex("by_username", (q) => q.eq("username", normalizeUsername(key))).unique();
    if (!u || u.isAdminAccount || u.deletedAt) fail("NOT_FOUND", "No user account with that username or email.");
    if (target.linkedUserIds.includes(u._id)) return;
    if (target.linkedUserIds.length >= 10) fail("LIMIT", "An admin can have at most 10 linked accounts.");
    await ctx.db.patch(target._id, { linkedUserIds: [...target.linkedUserIds, u._id] });
    await audit(ctx, admin, { action: "admin.link_account", entityType: "admin", entityId: target._id, after: { userId: u._id, username: u.username }, reason });
  },
});

export const unlinkAccount = mutation({
  args: { id: v.id("admins"), userId: v.id("users"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const target = await ctx.db.get(a.id);
    if (!target) fail("NOT_FOUND", "Admin not found.");
    // Removing a conflict-of-interest link needs a second admin.
    if (target.userId === admin.user._id) fail("INVALID", "Another admin has to remove a link from your own admin account.");
    await ctx.db.patch(target._id, { linkedUserIds: target.linkedUserIds.filter((x: Id<"users">) => x !== a.userId) });
    await audit(ctx, admin, { action: "admin.unlink_account", entityType: "admin", entityId: target._id, after: { userId: a.userId }, reason });
  },
});
