import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { assertNotOwnDeal, loadAsset, loadTx, previewPlans, settleContext, settlementView, userBrief } from "./lib/adminView";
import { notifyUser } from "./lib/notify";
import { prepareSettlement, settlementsOf } from "./lib/settlementStore";
import { logEvent } from "./lib/transitions";
import { TX_LIMITS } from "./lib/txRules";
import { formatUnits } from "./lib/money";

/**
 * Dispute workspace (spec §6.4, plan M6): queue sorted by SLA, both sides' claims and
 * evidence, request information with a deadline, message the parties, and decide
 * release / refund / split, which prepares the settlement for the release queue.
 */

const HOUR = 3_600_000;

async function loadDispute(ctx: Parameters<typeof loadTx>[0], id: Id<"disputes">) {
  const d = await ctx.db.get(id);
  if (!d) fail("NOT_FOUND", "Dispute not found.");
  return d;
}

/** Open disputes: overdue responses first, then by the oldest deadline / opening time. */
export const queue = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const open: Doc<"disputes">[] = [];
    for (const s of ["open", "awaiting_buyer", "awaiting_seller", "deciding"] as const) {
      open.push(...(await ctx.db.query("disputes").withIndex("by_status", (q) => q.eq("status", s)).take(500)));
    }
    const now = Date.now();
    const rows = await Promise.all(
      open.map(async (d) => {
        const tx = await ctx.db.get(d.txId);
        const lastEvidence = await ctx.db
          .query("disputeEvidence")
          .withIndex("by_dispute", (q) => q.eq("disputeId", d._id))
          .order("desc")
          .first();
        return {
          id: d._id,
          status: d.status,
          reason: d.reason,
          openedAt: d.openedAt,
          responseDeadline: d.responseDeadline ?? null,
          overdue: !!d.responseDeadline && d.responseDeadline < now,
          // The admin's turn: nothing requested, or a party just answered.
          needsAdmin: d.status === "open",
          lastActivity: lastEvidence?.at ?? d.openedAt,
          openedBy: (await ctx.db.get(d.openedBy))?.username ?? "?",
          tx: tx && {
            id: tx._id,
            ref: tx.ref,
            title: tx.title,
            status: tx.status,
            priceUsdCents: tx.priceUsdCents,
            buyer: (tx.buyerId && (await ctx.db.get(tx.buyerId))?.username) || null,
            seller: (tx.sellerId && (await ctx.db.get(tx.sellerId))?.username) || null,
          },
        };
      }),
    );
    const sla = (r: (typeof rows)[number]) => r.responseDeadline ?? r.openedAt;
    return rows.sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(b.needsAdmin) - Number(a.needsAdmin) || sla(a) - sla(b));
  },
});

export const get = query({
  args: { id: v.id("disputes") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const d = await ctx.db.get(id);
    if (!d) return null;
    const tx = await loadTx(ctx, d.txId);
    const asset = await loadAsset(ctx, tx.assetKey);
    const names = new Map<string, string>();
    const nameOf = async (uid: Id<"users"> | undefined) => {
      if (!uid) return null;
      if (!names.has(uid)) names.set(uid, (await ctx.db.get(uid))?.username ?? "?");
      return names.get(uid)!;
    };
    const sideOf = (uid: Id<"users"> | undefined) => (uid === tx.buyerId ? "buyer" : uid === tx.sellerId ? "seller" : "admin");
    const files = async (ids: Id<"attachments">[]) =>
      (
        await Promise.all(
          ids.map(async (aid) => {
            const f = await ctx.db.get(aid);
            return f && { id: f._id, fileName: f.fileName, mime: f.mime, size: f.size, url: await ctx.storage.getUrl(f.storageId) };
          }),
        )
      ).filter((f): f is NonNullable<typeof f> => !!f);

    const evidence = await ctx.db.query("disputeEvidence").withIndex("by_dispute", (q) => q.eq("disputeId", id)).collect();
    const delivery = await ctx.db.query("deliveries").withIndex("by_tx", (q) => q.eq("txId", tx._id)).order("desc").first();
    const messages = await ctx.db.query("messages").withIndex("by_tx_at", (q) => q.eq("txId", tx._id)).order("desc").take(100);
    const settlements = (await settlementsOf(ctx, tx._id)).filter((s) => s.status !== "cancelled");
    const hasMoney = BigInt(tx.amountReceived ?? "0") > 0n && !!tx.quote;
    const c = hasMoney ? await settleContext(ctx, tx) : null;

    return {
      id: d._id,
      status: d.status,
      reason: d.reason,
      description: d.description,
      openedBy: sideOf(d.openedBy),
      openedByName: await nameOf(d.openedBy),
      openedAt: d.openedAt,
      responseDeadline: d.responseDeadline ?? null,
      outcome: d.outcome ?? null,
      publicReason: d.publicReason ?? null,
      internalReason: d.internalReason ?? null,
      decidedBy: await nameOf(d.decidedBy),
      tx: {
        id: tx._id,
        ref: tx.ref,
        title: tx.title,
        description: tx.description,
        category: tx.category,
        status: tx.status,
        priceUsdCents: tx.priceUsdCents,
        symbol: asset.symbol,
        network: asset.network,
        received: c ? formatUnits(c.received, asset.decimals) : null,
      },
      buyer: await userBrief(ctx, tx.buyerId),
      seller: await userBrief(ctx, tx.sellerId),
      evidence: await Promise.all(
        evidence.map(async (e) => ({ id: e._id, side: e.submitterType === "admin" ? "admin" : sideOf(e.submittedBy), by: await nameOf(e.submittedBy), text: e.text, files: await files(e.attachmentIds), at: e.at })),
      ),
      delivery: delivery && { method: delivery.method, notes: delivery.notes, txHash: delivery.txHash ?? null, at: delivery.markedAt, files: await files(delivery.proofAttachmentIds) },
      messages: await Promise.all(
        messages.reverse().map(async (m) => ({ id: m._id, side: m.senderType === "admin" ? "admin" : m.senderType === "system" ? "system" : sideOf(m.senderId), by: await nameOf(m.senderId), body: m.body, files: await files(m.attachmentIds), at: m.at })),
      ),
      preview: c && !settlements.length && tx.status === "disputed" ? previewPlans(tx, c) : {},
      settlements: settlements.map((s) => settlementView(s, asset)),
      canDecide: tx.status === "disputed" && !settlements.length && hasMoney,
    };
  },
});

/** Ask one side for information, with a response deadline (default 72 h, spec §3). */
export const requestInfo = mutation({
  args: { id: v.id("disputes"), from: v.union(v.literal("buyer"), v.literal("seller")), message: v.string(), hours: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const d = await loadDispute(ctx, a.id);
    const tx = await loadTx(ctx, d.txId);
    assertNotOwnDeal(admin, tx);
    if (d.status === "resolved" || d.status === "deciding") fail("INVALID_STATE", "This dispute has already been decided.");
    const message = requireReason(a.message, 10, 2000);
    const hours = Math.round(a.hours ?? 72);
    if (hours < 12 || hours > 168) fail("INVALID", "Give a deadline between 12 hours and 7 days.");
    const deadline = Date.now() + hours * HOUR;
    await ctx.db.insert("disputeEvidence", { disputeId: d._id, submittedBy: admin.user._id, submitterType: "admin", text: `Request to the ${a.from}: ${message}`, attachmentIds: [], at: Date.now() });
    await ctx.db.patch(d._id, { status: a.from === "buyer" ? "awaiting_buyer" : "awaiting_seller", responseDeadline: deadline });
    await logEvent(ctx, tx._id, "dispute_info_requested", { actor: "admin", userId: admin.user._id }, { from: a.from, deadline });
    await audit(ctx, admin, { action: "dispute.request_info", entityType: "dispute", entityId: d._id, before: { status: d.status }, after: { status: `awaiting_${a.from}`, deadline }, reason: message });
    await notifyUser(ctx, a.from === "buyer" ? tx.buyerId : tx.sellerId, {
      type: "dispute_info_requested",
      title: `We need information about your dispute: ${tx.title}`,
      body: `${message} Please respond on the deal page within ${hours} hours. After that we may decide on the evidence we have.`,
      txId: tx._id,
    });
  },
});

/** Post a message into the deal chat as the EscrowShield team (both parties see it). */
export const message = mutation({
  args: { txId: v.id("transactions"), body: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const tx = await loadTx(ctx, a.txId);
    assertNotOwnDeal(admin, tx);
    const body = a.body.trim();
    if (body.length < 2 || body.length > TX_LIMITS.chat.max) fail("INVALID", "Write a message of up to 4,000 characters.");
    await ctx.db.insert("messages", { txId: tx._id, senderId: admin.user._id, senderType: "admin", body, attachmentIds: [], readBy: [admin.user._id], at: Date.now() });
    await audit(ctx, admin, { action: "tx.message", entityType: "transaction", entityId: tx._id, after: { body } });
    for (const id of [tx.buyerId, tx.sellerId]) {
      await notifyUser(ctx, id, { type: "admin_message", title: `Message from EscrowShield: ${tx.title}`, body: body.slice(0, 140), txId: tx._id });
    }
  },
});

/**
 * Decide the dispute. Prepares the settlement (amounts from the frozen quote, destinations
 * from the locked wallets); the dispute resolves when the last transfer is marked paid.
 */
export const decide = mutation({
  args: {
    id: v.id("disputes"),
    outcome: v.union(v.literal("release"), v.literal("refund"), v.literal("split")),
    sellerPercent: v.optional(v.number()),
    publicReason: v.string(),
    internalReason: v.string(),
  },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const d = await loadDispute(ctx, a.id);
    if (d.status === "resolved" || d.status === "deciding") fail("INVALID_STATE", "This dispute has already been decided.");
    const tx = await loadTx(ctx, d.txId);
    if (tx.status !== "disputed") fail("INVALID_STATE", tx.status === "on_hold" ? "Release the hold before deciding." : "This deal isn't in dispute.");
    const publicReason = requireReason(a.publicReason, 20, 2000);
    const internalReason = requireReason(a.internalReason, 5, 2000);
    const { settlementIds } = await prepareSettlement(ctx, admin, tx, { kind: a.outcome, sellerPercent: a.sellerPercent, reason: `Dispute decision: ${internalReason}` });
    await ctx.db.patch(d._id, { status: "deciding", outcome: a.outcome, publicReason, internalReason, decidedBy: admin.user._id, responseDeadline: undefined });
    await ctx.db.insert("disputeEvidence", { disputeId: d._id, submittedBy: admin.user._id, submitterType: "admin", text: `Decision: ${a.outcome}${a.outcome === "split" ? ` (${a.sellerPercent}% to the seller)` : ""}. ${publicReason}`, attachmentIds: [], at: Date.now() });
    await audit(ctx, admin, { action: "dispute.decide", entityType: "dispute", entityId: d._id, before: { status: d.status }, after: { outcome: a.outcome, sellerPercent: a.sellerPercent, settlementIds }, reason: internalReason });
    const what = a.outcome === "release" ? "The seller will be paid." : a.outcome === "refund" ? "The buyer will be refunded." : `The funds will be split: ${a.sellerPercent}% to the seller, the rest to the buyer.`;
    for (const id of [tx.buyerId, tx.sellerId]) {
      await notifyUser(ctx, id, { type: "dispute_decided", title: `Dispute decided: ${tx.title}`, body: `${what} ${publicReason}`, txId: tx._id });
    }
    return { settlementIds };
  },
});
