import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, requireUser } from "./lib/auth";
import { emails } from "./lib/emailTemplates";
import { PREF_GROUPS, type Prefs } from "./lib/notificationCatalogue";
import { adminRecipients, appUrl, getPrefs, txCard } from "./lib/notify";
import { getSetting } from "./lib/settings";

export const isAdminType = (n: Doc<"notifications">) => n.type.startsWith("admin.");

// ───────────────────────── User feed ─────────────────────────

/** The signed-in user's feed, newest first. Admin alerts live in the admin feed instead. */
export const list = query({
  args: { paginationOpts: paginationOptsValidator, unreadOnly: v.optional(v.boolean()) },
  handler: async (ctx, { paginationOpts, unreadOnly }) => {
    const { user } = await requireUser(ctx);
    const q = unreadOnly
      ? ctx.db.query("notifications").withIndex("by_user_read", (q) => q.eq("userId", user._id).eq("readAt", undefined))
      : ctx.db.query("notifications").withIndex("by_user_at", (q) => q.eq("userId", user._id));
    const page = await q.order("desc").paginate(paginationOpts);
    return {
      ...page,
      page: page.page
        .filter((n) => !isAdminType(n))
        .map((n) => ({ id: n._id, type: n.type, title: n.title, body: n.body, link: n.link ?? null, read: !!n.readAt, at: n.at })),
    };
  },
});

export async function unreadFor(ctx: QueryCtx, userId: Id<"users">, admin: boolean) {
  const rows = await ctx.db
    .query("notifications")
    .withIndex("by_user_read", (q) => q.eq("userId", userId).eq("readAt", undefined))
    .take(500);
  return rows.filter((n) => isAdminType(n) === admin).length;
}

export const unreadCount = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    return unreadFor(ctx, user._id, false);
  },
});

export const markRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, { id }) => {
    const { user } = await requireUser(ctx);
    const n = await ctx.db.get(id);
    if (!n || n.userId !== user._id) fail("NOT_FOUND", "Notification not found.");
    if (!n.readAt) await ctx.db.patch(id, { readAt: Date.now() });
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", user._id).eq("readAt", undefined))
      .take(500);
    const now = Date.now();
    for (const n of rows) if (!isAdminType(n)) await ctx.db.patch(n._id, { readAt: now });
  },
});

// ───────────────────────── Preferences ─────────────────────────

export const prefs = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    const stored = await getPrefs(ctx, user._id);
    return PREF_GROUPS.map((g) => ({
      key: g.key,
      label: g.label,
      description: g.description,
      canDisable: g.canDisable,
      email: g.canDisable ? (stored?.[g.key]?.email ?? true) : true,
    }));
  },
});

export const setPref = mutation({
  args: { key: v.string(), email: v.boolean() },
  handler: async (ctx, { key, email }) => {
    const { user } = await requireUser(ctx);
    const group = PREF_GROUPS.find((g) => g.key === key);
    if (!group) fail("INVALID", "Unknown notification setting.");
    if (!group.canDisable) fail("INVALID", "Security and money emails can't be turned off.");
    const row = await ctx.db
      .query("notificationPrefs")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    // In-app is always on (§11); only the email channel is a preference.
    const next: Prefs = { ...(row?.prefs ?? {}), [key]: { inApp: true, email } };
    if (row) await ctx.db.patch(row._id, { prefs: next });
    else await ctx.db.insert("notificationPrefs", { userId: user._id, prefs: next });
  },
});

// ───────────────────────── Chat email batching ─────────────────────────

/**
 * Runs 10 minutes after the first unread chat notification of a deal. Sends one email
 * covering every message since, unless the user has already read the chat.
 */
export const sendChatEmail = internalMutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { notificationId }) => {
    const n = await ctx.db.get(notificationId);
    if (!n || n.readAt || !n.txId) return;
    const [user, tx] = await Promise.all([ctx.db.get(n.userId), ctx.db.get(n.txId)]);
    if (!user || user.deletedAt || !tx) return;
    const unread = (
      await ctx.db
        .query("messages")
        .withIndex("by_tx_at", (q) => q.eq("txId", tx._id).gte("at", n.at - 1000))
        .collect()
    ).filter((m) => !m.readBy.includes(user._id));
    if (unread.length === 0) return;
    const last = unread[unread.length - 1];
    const sender = last.senderId ? await ctx.db.get(last.senderId) : null;
    const mail = emails.chatDigest(
      {
        from: sender?.username ?? "your counterparty",
        count: unread.length,
        preview: last.body ? last.body.slice(0, 200) : "Sent a file.",
        url: `${appUrl()}/app/transactions/${tx._id}`,
        card: await txCard(ctx, tx),
      },
      user.antiPhishingCode,
    );
    await ctx.scheduler.runAfter(0, internal.email.send, { to: user.email, ...mail });
  },
});

// ───────────────────────── Daily digest ─────────────────────────

/** Daily admin digest (cron): what is waiting in each queue. Skipped when switched off. */
export const dailyDigest = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!(await getSetting(ctx, "alerts.dailyDigest"))) return;
    const countStatus = async (status: Doc<"transactions">["status"]) =>
      (
        await ctx.db
          .query("transactions")
          .withIndex("by_status", (q) => q.eq("status", status))
          .take(1000)
      ).length;
    const disputes = await ctx.db.query("disputes").withIndex("by_status").take(2000);
    const openDisputes = disputes.filter((d) => d.status !== "resolved");
    const now = Date.now();
    const rows = [
      { label: "Payments to confirm", value: String(await countStatus("payment_submitted")) },
      { label: "Deals waiting for release", value: String(await countStatus("accepted")) },
      { label: "Withdrawals to approve", value: String((await ctx.db.query("withdrawals").withIndex("by_status", (q) => q.eq("status", "requested")).take(1000)).length) },
      {
        label: "Settlements to credit",
        value: String((await ctx.db.query("settlements").withIndex("by_status", (q) => q.eq("status", "pending")).take(1000)).length),
      },
      { label: "KYC reviews", value: String((await ctx.db.query("kycSubmissions").withIndex("by_status", (q) => q.eq("status", "pending")).take(1000)).length) },
      { label: "Open disputes", value: String(openDisputes.length) },
      { label: "Disputes past their deadline", value: String(openDisputes.filter((d) => d.responseDeadline && d.responseDeadline < now).length) },
      { label: "Deals on hold", value: String(await countStatus("on_hold")) },
      { label: "Unresolved risk flags", value: String((await ctx.db.query("riskEvents").withIndex("by_resolved", (q) => q.eq("resolved", false)).take(1000)).length) },
      { label: "Open support tickets", value: String((await ctx.db.query("supportTickets").withIndex("by_status", (q) => q.eq("status", "open")).take(1000)).length) },
    ];
    const date = new Date(now).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const mail = emails.adminDigest({ date, rows, url: `${appUrl()}/admin` });
    const { emails: to } = await adminRecipients(ctx);
    for (const addr of to) await ctx.scheduler.runAfter(0, internal.email.send, { to: addr, ...mail });
  },
});
