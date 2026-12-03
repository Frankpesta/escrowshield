import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { notifyUser } from "./lib/notify";
import { TERMINAL } from "./lib/transitions";
import { limitsFor } from "./lib/tiers";

/** Admin users module (spec §6, plan M7): search, full record, suspend/ban/reactivate, sign out everywhere. */

const userStatus = v.union(v.literal("active"), v.literal("suspended"), v.literal("banned"));
const kyc = v.union(v.literal("none"), v.literal("pending"), v.literal("approved"), v.literal("rejected"));

function row(u: Doc<"users">) {
  return {
    id: u._id,
    username: u.username,
    displayName: u.displayName ?? null,
    email: u.email,
    status: u.status,
    kycStatus: u.kycStatus,
    tier: u.tier,
    completedCount: u.completedCount,
    disputesLost: u.disputesLost ?? 0,
    closed: !!u.deletedAt,
    createdAt: u._creationTime,
  };
}

/**
 * Exact email or username matches use the indexes; anything else filters the newest
 * 1,000 accounts by substring. Admin accounts are listed in Admin team, not here.
 */
export const list = query({
  args: { search: v.optional(v.string()), status: v.optional(userStatus), kycStatus: v.optional(kyc), limit: v.optional(v.number()) },
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    const limit = Math.min(Math.max(a.limit ?? 50, 1), 200);
    const q = a.search?.trim().toLowerCase().replace(/^@/, "") ?? "";
    let rows: Doc<"users">[];
    if (q) {
      const exact =
        (await ctx.db.query("users").withIndex("by_email", (x) => x.eq("email", q)).unique()) ??
        (await ctx.db.query("users").withIndex("by_username", (x) => x.eq("username", q)).unique());
      rows = exact
        ? [exact]
        : (await ctx.db.query("users").order("desc").take(1000)).filter(
            (u) => u.email.includes(q) || u.username.includes(q) || (u.displayName ?? "").toLowerCase().includes(q),
          );
    } else if (a.kycStatus) {
      rows = await ctx.db.query("users").withIndex("by_kycStatus", (x) => x.eq("kycStatus", a.kycStatus!)).order("desc").take(1000);
    } else if (a.status) {
      rows = await ctx.db.query("users").withIndex("by_status", (x) => x.eq("status", a.status!)).order("desc").take(1000);
    } else {
      rows = await ctx.db.query("users").order("desc").take(limit * 2);
    }
    return rows
      .filter((u) => !u.isAdminAccount && (!a.status || u.status === a.status) && (!a.kycStatus || u.kycStatus === a.kycStatus))
      .slice(0, limit)
      .map(row);
  },
});

export const counts = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const n = async (status: Doc<"users">["status"]) =>
      (await ctx.db.query("users").withIndex("by_status", (x) => x.eq("status", status)).take(5000)).filter((u) => !u.isAdminAccount).length;
    return { active: await n("active"), suspended: await n("suspended"), banned: await n("banned") };
  },
});

export const get = query({
  args: { id: v.id("users") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const u = await ctx.db.get(id);
    if (!u || u.isAdminAccount) return null;
    const deals = [
      ...(await ctx.db.query("transactions").withIndex("by_buyer_status", (x) => x.eq("buyerId", id)).collect()),
      ...(await ctx.db.query("transactions").withIndex("by_seller_status", (x) => x.eq("sellerId", id)).collect()),
    ].sort((x, y) => y._creationTime - x._creationTime);
    const kycRows = await ctx.db.query("kycSubmissions").withIndex("by_user", (x) => x.eq("userId", id)).order("desc").take(5);
    const risk = await ctx.db.query("riskEvents").withIndex("by_user", (x) => x.eq("userId", id)).order("desc").take(20);
    const logins = await ctx.db.query("sessionsLog").withIndex("by_user_at", (x) => x.eq("userId", id)).order("desc").take(15);
    const wallets = (await ctx.db.query("payoutWallets").withIndex("by_user", (x) => x.eq("userId", id)).collect()).filter((w) => w.status === "active");
    const history = await ctx.db.query("auditLog").withIndex("by_entity", (x) => x.eq("entityType", "user").eq("entityId", id)).order("desc").take(20);
    const actorNames = new Map<string, string>();
    for (const h of history) if (h.actorId && !actorNames.has(h.actorId)) actorNames.set(h.actorId, (await ctx.db.get(h.actorId))?.username ?? "?");
    const tiers = await limitsFor(ctx, u);
    return {
      ...row(u),
      country: u.country ?? null,
      bio: u.bio ?? null,
      riskScore: u.riskScore,
      ratingAvg: u.ratingAvg,
      ratingCount: u.ratingCount,
      customLimits: u.customLimits ?? null,
      limits: tiers,
      kycApprovedAt: u.kycApprovedAt ?? null,
      emailVerified: !!u.emailVerifiedAt,
      kyc: kycRows.map((k) => ({ id: k._id, status: k.status, legalName: k.legalName, submittedAt: k.submittedAt, rejectionReason: k.rejectionReason ?? null })),
      deals: deals.slice(0, 25).map((t) => ({
        id: t._id,
        ref: t.ref,
        title: t.title,
        status: t.status,
        role: t.buyerId === id ? "buyer" : "seller",
        priceUsdCents: t.priceUsdCents,
        open: !TERMINAL.includes(t.status) && t.status !== "draft",
        at: t._creationTime,
      })),
      dealCount: deals.length,
      openDeals: deals.filter((t) => !TERMINAL.includes(t.status) && t.status !== "draft").length,
      risk: risk.map((r) => ({ id: r._id, rule: r.rule, severity: r.severity, resolved: r.resolved, at: r.at })),
      logins: logins.map((l) => ({ id: l._id, event: l.event, ip: l.ip ?? null, country: l.country ?? null, at: l.at })),
      wallets: wallets.map((w) => ({ id: w._id, label: w.label, assetKey: w.assetKey, address: w.address })),
      history: history.map((h) => ({ id: h._id, action: h.action, by: h.actorId ? (actorNames.get(h.actorId) ?? "?") : h.actorType, reason: h.reason ?? null, at: h.at })),
    };
  },
});

const STATUS_COPY = {
  active: { title: "Your account is active again", body: "Our team lifted the restriction on your account. You can use EscrowShield as normal." },
  suspended: {
    title: "Your account is suspended",
    body: "Our team suspended your account while we review it. Deals in progress are protected and stay in escrow. Contact support if you have questions.",
  },
  banned: { title: "Your account is closed", body: "Our team closed your account. Funds held for deals in progress will be settled by our team. Contact support with any questions." },
} as const;

export const setStatus = mutation({
  args: { id: v.id("users"), status: userStatus, reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const u = await ctx.db.get(a.id);
    if (!u || u.isAdminAccount || u.deletedAt) fail("NOT_FOUND", "User not found.");
    if (admin.admin.linkedUserIds.includes(u._id)) fail("OWN_ACCOUNT", "Another admin has to change your own account.");
    if (u.status === a.status) return;
    const now = Date.now();
    await ctx.db.patch(u._id, { status: a.status, updatedAt: now });
    if (a.status !== "active") {
      for (const s of await ctx.db.query("authSessions").withIndex("by_user_state", (x) => x.eq("userId", u._id).eq("state", "active")).collect()) {
        await ctx.db.patch(s._id, { state: "revoked", revokedAt: now, revokedReason: `admin_${a.status}` });
      }
    }
    await audit(ctx, admin, { action: `user.${a.status === "active" ? "reactivate" : a.status === "suspended" ? "suspend" : "ban"}`, entityType: "user", entityId: u._id, before: { status: u.status }, after: { status: a.status }, reason });
    await notifyUser(ctx, u._id, { type: "account_status", ...STATUS_COPY[a.status], link: "/contact" });
  },
});

export const signOutEverywhere = mutation({
  args: { id: v.id("users"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const u = await ctx.db.get(a.id);
    if (!u || u.isAdminAccount) fail("NOT_FOUND", "User not found.");
    const now = Date.now();
    let n = 0;
    for (const s of await ctx.db.query("authSessions").withIndex("by_user_state", (x) => x.eq("userId", u._id).eq("state", "active")).collect()) {
      await ctx.db.patch(s._id, { state: "revoked", revokedAt: now, revokedReason: "admin_signout" });
      n++;
    }
    await audit(ctx, admin, { action: "user.sign_out_all", entityType: "user", entityId: u._id, after: { sessions: n }, reason });
    return n;
  },
});
