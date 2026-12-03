import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { fail } from "./lib/auth";
import { requireParty } from "./lib/txAccess";
import { notifyUser } from "./lib/notify";
import { TX_LIMITS } from "./lib/txRules";
import { rateLimit } from "./lib/rateLimit";

/** Deal chat between the two parties (admin messages arrive in M6 and render in emerald). */
export const list = query({
  args: { txId: v.id("transactions") },
  handler: async (ctx, { txId }) => {
    const p = await requireParty(ctx, txId);
    const msgs = await ctx.db
      .query("messages")
      .withIndex("by_tx_at", (q) => q.eq("txId", txId))
      .order("desc")
      .take(300);
    const names = new Map<string, string>();
    const out = [];
    for (const m of msgs.reverse()) {
      if (m.senderId && !names.has(m.senderId)) names.set(m.senderId, (await ctx.db.get(m.senderId))?.username ?? "user");
      const files = [];
      for (const id of m.attachmentIds) {
        const a = await ctx.db.get(id);
        if (a) files.push({ id: a._id, fileName: a.fileName, mime: a.mime, size: a.size, url: await ctx.storage.getUrl(a.storageId) });
      }
      out.push({
        id: m._id,
        body: m.body,
        from: m.senderType === "user" ? (m.senderId === p.user._id ? "me" : "them") : m.senderType,
        username: m.senderId ? (names.get(m.senderId) ?? null) : null,
        files,
        readByOther: p.otherId ? m.readBy.includes(p.otherId) : false,
        at: m.at,
      });
    }
    return out;
  },
});

export const send = mutation({
  args: { txId: v.id("transactions"), body: v.string(), attachmentIds: v.array(v.id("attachments")) },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    if (p.tx.status === "draft" || !p.otherId) fail("INVALID_STATE", "Chat opens once the other party joins.");
    await rateLimit(ctx, "chat", p.user._id);
    const body = a.body.trim();
    if (!body && a.attachmentIds.length === 0) fail("INVALID", "Write a message or attach a file.");
    if (body.length > TX_LIMITS.chat.max) fail("INVALID", "Messages are limited to 4,000 characters.");
    if (a.attachmentIds.length > TX_LIMITS.files.maxPerUpload) fail("INVALID", "Attach at most 10 files.");
    for (const id of a.attachmentIds) {
      const att = await ctx.db.get(id);
      if (!att || att.txId !== a.txId || att.uploaderId !== p.user._id || att.purpose !== "chat") fail("INVALID_FILE", "One of the files isn't valid.");
    }
    const now = Date.now();
    await ctx.db.insert("messages", { txId: a.txId, senderId: p.user._id, senderType: "user", body, attachmentIds: a.attachmentIds, readBy: [p.user._id], at: now });
    // In-app only, and at most one unread chat notification per deal at a time.
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", p.otherId!).eq("readAt", undefined))
      .filter((q) => q.and(q.eq(q.field("txId"), a.txId), q.eq(q.field("type"), "chat")))
      .first();
    if (!unread) {
      await notifyUser(ctx, p.otherId, {
        type: "chat",
        title: `New message from @${p.user.username}`,
        body: body ? body.slice(0, 140) : "Sent a file.",
        txId: a.txId,
      });
    }
  },
});

export const markRead = mutation({
  args: { txId: v.id("transactions") },
  handler: async (ctx, { txId }) => {
    const p = await requireParty(ctx, txId);
    const msgs = await ctx.db
      .query("messages")
      .withIndex("by_tx_at", (q) => q.eq("txId", txId))
      .order("desc")
      .take(100);
    for (const m of msgs) if (!m.readBy.includes(p.user._id)) await ctx.db.patch(m._id, { readBy: [...m.readBy, p.user._id] });
    // Reading the chat also clears its notification, which cancels the batched chat email.
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", p.user._id).eq("readAt", undefined))
      .filter((q) => q.and(q.eq(q.field("txId"), txId), q.eq(q.field("type"), "chat")))
      .collect();
    const now = Date.now();
    for (const n of unread) await ctx.db.patch(n._id, { readAt: now });
  },
});
