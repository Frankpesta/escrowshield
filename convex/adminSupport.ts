import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit } from "./lib/audit";
import { emails } from "./lib/emailTemplates";
import { appUrl, notifyUser } from "./lib/notify";

/** Admin support inbox (spec §6, plan M7). Replies are emailed and, for account holders, appear in the app. */

const statusV = v.union(v.literal("open"), v.literal("pending"), v.literal("closed"));

export const list = query({
  args: { status: v.optional(statusV), search: v.optional(v.string()) },
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    const q = a.search?.trim().toLowerCase() ?? "";
    let rows: Doc<"supportTickets">[];
    if (a.status) rows = await ctx.db.query("supportTickets").withIndex("by_status", (x) => x.eq("status", a.status!)).order("desc").take(500);
    else rows = await ctx.db.query("supportTickets").order("desc").take(500);
    if (q) {
      rows = rows.filter((t) => t.email.includes(q) || (t.name ?? "").toLowerCase().includes(q) || (t.txRef ?? "").toLowerCase() === q || t.message.toLowerCase().includes(q));
    }
    const names = new Map<Id<"users">, string>();
    const out = [];
    for (const t of rows.slice(0, 200)) {
      if (t.assignedTo && !names.has(t.assignedTo)) names.set(t.assignedTo, (await ctx.db.get(t.assignedTo))?.username ?? "?");
      const last = t.replies[t.replies.length - 1];
      out.push({
        id: t._id,
        topic: t.topic,
        name: t.name || null,
        email: t.email,
        txRef: t.txRef ?? null,
        status: t.status,
        preview: (last?.body ?? t.message).slice(0, 140),
        lastBy: last?.by ?? "user",
        replies: t.replies.length,
        assignedTo: t.assignedTo ? names.get(t.assignedTo)! : null,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt ?? t.createdAt,
      });
    }
    return out.sort((x, y) => y.updatedAt - x.updatedAt);
  },
});

export const counts = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const n = async (s: "open" | "pending" | "closed") => (await ctx.db.query("supportTickets").withIndex("by_status", (x) => x.eq("status", s)).take(2000)).length;
    return { open: await n("open"), pending: await n("pending"), closed: await n("closed") };
  },
});

export const get = query({
  args: { id: v.id("supportTickets") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const t = await ctx.db.get(id);
    if (!t) return null;
    const user = t.userId ? await ctx.db.get(t.userId) : await ctx.db.query("users").withIndex("by_email", (x) => x.eq("email", t.email)).unique();
    const tx = t.txRef ? await ctx.db.query("transactions").withIndex("by_ref", (x) => x.eq("ref", t.txRef!)).unique() : null;
    const authors = new Map<string, string>();
    for (const r of t.replies) if (r.authorId && !authors.has(r.authorId)) authors.set(r.authorId, (await ctx.db.get(r.authorId))?.username ?? "?");
    return {
      id: t._id,
      topic: t.topic,
      name: t.name || null,
      email: t.email,
      status: t.status,
      message: t.message,
      createdAt: t.createdAt,
      txRef: t.txRef ?? null,
      txId: tx?._id ?? null,
      user: user && !user.isAdminAccount ? { id: user._id, username: user.username, kycStatus: user.kycStatus, status: user.status } : null,
      assignedTo: t.assignedTo ?? null,
      replies: t.replies.map((r) => ({ by: r.by, author: r.authorId ? (authors.get(r.authorId) ?? null) : null, body: r.body, at: r.at })),
    };
  },
});

/**
 * Admin reply: appended to the thread, emailed to the requester, and shown in the app for
 * account holders. Setting the status in the same step (usually "pending" = waiting on them).
 */
export const reply = mutation({
  args: { id: v.id("supportTickets"), body: v.string(), status: statusV },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const t = await ctx.db.get(a.id);
    if (!t) fail("NOT_FOUND", "Ticket not found.");
    const body = a.body.trim();
    if (body.length < 2 || body.length > 5000) fail("INVALID", "Write a reply of up to 5,000 characters.");
    const now = Date.now();
    await ctx.db.patch(t._id, {
      replies: [...t.replies, { by: "admin", authorId: admin.user._id, body, at: now }],
      status: a.status,
      assignedTo: t.assignedTo ?? admin.user._id,
      updatedAt: now,
    });
    const account = t.userId ? await ctx.db.get(t.userId) : await ctx.db.query("users").withIndex("by_email", (x) => x.eq("email", t.email)).unique();
    const url = account && !account.deletedAt ? `${appUrl()}/app/help?ticket=${t._id}` : `${appUrl()}/contact`;
    const mail = emails.supportReply({ topic: t.topic, reply: body, url }, account?.antiPhishingCode);
    await ctx.scheduler.runAfter(0, internal.email.send, { to: t.email, ...mail });
    if (account && !account.deletedAt && !account.isAdminAccount) {
      await notifyUser(ctx, account._id, { type: "support_reply", title: `Support replied: ${t.topic}`, body: body.slice(0, 160), link: `/app/help?ticket=${t._id}`, email: false });
    }
    await audit(ctx, admin, { action: "support.reply", entityType: "supportTicket", entityId: t._id, after: { status: a.status } });
  },
});

export const setStatus = mutation({
  args: { id: v.id("supportTickets"), status: statusV },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const t = await ctx.db.get(a.id);
    if (!t) fail("NOT_FOUND", "Ticket not found.");
    if (t.status === a.status) return;
    await ctx.db.patch(t._id, { status: a.status, updatedAt: Date.now() });
    await audit(ctx, admin, { action: "support.status", entityType: "supportTicket", entityId: t._id, before: { status: t.status }, after: { status: a.status } });
  },
});

export const assign = mutation({
  args: { id: v.id("supportTickets"), toMe: v.boolean() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const t = await ctx.db.get(a.id);
    if (!t) fail("NOT_FOUND", "Ticket not found.");
    await ctx.db.patch(t._id, { assignedTo: a.toMe ? admin.user._id : undefined, updatedAt: Date.now() });
  },
});
