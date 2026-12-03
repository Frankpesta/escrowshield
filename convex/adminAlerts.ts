import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { fail, requireAdmin } from "./lib/auth";
import { audit } from "./lib/audit";
import { adminRecipients } from "./lib/notify";
import { getSetting } from "./lib/settings";
import { isAdminType, unreadFor } from "./notifications";

/** Admin alerts (§11): the console feed and who gets alert emails. */

export const feed = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_at", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(200);
    const items = rows
      .filter(isAdminType)
      .slice(0, 40)
      .map((n) => ({ id: n._id, kind: n.type.slice(6), title: n.title, body: n.body, link: n.link ?? null, read: !!n.readAt, at: n.at }));
    return { items, unread: await unreadFor(ctx, user._id, true) };
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", user._id).eq("readAt", undefined))
      .take(500);
    const now = Date.now();
    for (const n of rows) if (isAdminType(n)) await ctx.db.patch(n._id, { readAt: now });
  },
});

export const settings = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const { emails: recipients } = await adminRecipients(ctx);
    return {
      adminEmails: [...(await getSetting(ctx, "alerts.adminEmails"))],
      instantEmail: await getSetting(ctx, "alerts.instantEmail"),
      dailyDigest: await getSetting(ctx, "alerts.dailyDigest"),
      effectiveRecipients: recipients,
    };
  },
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const setSettings = mutation({
  args: { adminEmails: v.array(v.string()), instantEmail: v.boolean(), dailyDigest: v.boolean() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const list = [...new Set(a.adminEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
    if (list.length > 20) fail("INVALID", "Add at most 20 addresses.");
    const bad = list.find((e) => !EMAIL_RE.test(e));
    if (bad) fail("INVALID", `"${bad}" isn't a valid email address.`);
    const now = Date.now();
    const next = { "alerts.adminEmails": list, "alerts.instantEmail": a.instantEmail, "alerts.dailyDigest": a.dailyDigest } as const;
    const before: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(next)) {
      const row = await ctx.db
        .query("settings")
        .withIndex("by_key", (q) => q.eq("key", key))
        .unique();
      before[key] = row?.value;
      if (row) await ctx.db.patch(row._id, { value, updatedAt: now });
      else await ctx.db.insert("settings", { key, value, updatedAt: now });
    }
    await audit(ctx, admin, { action: "settings.alerts", entityType: "setting", entityId: "alerts", before, after: next });
  },
});

