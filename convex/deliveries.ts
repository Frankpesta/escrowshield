import { v } from "convex/values";
import { mutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { fail } from "./lib/auth";
import { applyTransition, logEvent } from "./lib/transitions";
import { requireParty, type PartyCtx } from "./lib/txAccess";
import { alertAdmins, notifyUser } from "./lib/notify";
import { assertNotMaintenance } from "./lib/settings";
import { cancelPending, settlementsOf } from "./lib/settlementStore";
import { checkCancellations } from "./lib/risk";
import { isValidTxHash, TX_LIMITS } from "./lib/txRules";

async function checkAttachments(ctx: MutationCtx, p: PartyCtx, ids: Id<"attachments">[], purpose: "delivery_proof" | "evidence") {
  if (ids.length > TX_LIMITS.files.maxPerUpload) fail("INVALID", `Attach at most ${TX_LIMITS.files.maxPerUpload} files.`);
  for (const id of ids) {
    const a = await ctx.db.get(id);
    if (!a || a.txId !== p.tx._id || a.uploaderId !== p.user._id || a.purpose !== purpose) fail("INVALID_FILE", "One of the files isn't valid. Upload it again.");
  }
}

/** Seller delivers (only after the payment is confirmed). For swaps, the proof is the on-chain send. */
export const markDelivered = mutation({
  args: {
    txId: v.id("transactions"),
    method: v.union(v.literal("file"), v.literal("domain_push"), v.literal("credentials"), v.literal("crypto_sent"), v.literal("other")),
    notes: v.string(),
    txHash: v.optional(v.string()),
    attachmentIds: v.array(v.id("attachments")),
  },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    await assertNotMaintenance(ctx);
    if (p.role !== "seller") fail("FORBIDDEN", "Only the seller delivers.");
    // The buyer already cancelled for a missed delivery window; the refund is queued.
    if (p.tx.cancelRequest) fail("CANCELLED_BY_BUYER", "The buyer cancelled after your delivery window ended, so this deal is being refunded. Contact support if you think that's wrong.");
    const notes = a.notes.trim();
    if (notes.length < TX_LIMITS.deliveryNotes.min || notes.length > TX_LIMITS.deliveryNotes.max) {
      fail("INVALID", "Describe what you delivered and how the buyer can check it (5–5,000 characters).");
    }
    const swap = p.tx.category === "crypto_swap";
    // Two-sided swaps: the seller deposits into escrow instead of delivering to the buyer.
    if (swap && p.tx.sellerDeposit) fail("INVALID", "In this swap, deposit your coins into escrow from the deal page. Our team confirms it, then releases both sides.");
    if (swap && a.method !== "crypto_sent") fail("INVALID", "For a crypto swap, deliver by sending the crypto and entering its transaction hash.");
    if (!swap && a.method === "crypto_sent") fail("INVALID", "Choose how you delivered the item.");
    let txHash: string | undefined;
    if (swap) {
      txHash = a.txHash?.trim();
      // The swap coin may be on any chain, so accept the two common hash shapes.
      if (!txHash || !(isValidTxHash({ addressRegex: "0x" }, txHash) || isValidTxHash({ addressRegex: "" }, txHash))) {
        fail("INVALID_HASH", "Enter the transaction hash of the crypto you sent.");
      }
    }
    if (a.method === "file" && a.attachmentIds.length === 0) fail("INVALID", "Attach the delivered files.");
    await checkAttachments(ctx, p, a.attachmentIds, "delivery_proof");

    const now = Date.now();
    await ctx.db.insert("deliveries", { txId: p.tx._id, method: a.method, notes, txHash, proofAttachmentIds: a.attachmentIds, markedAt: now });
    await applyTransition(ctx, p.tx, "deliver", { actor: "seller", userId: p.user._id }, { data: { method: a.method } });
    await notifyUser(ctx, p.otherId, {
      type: "delivered",
      title: `Delivered: ${p.tx.title}`,
      body: swap
        ? "The seller says they've sent the crypto. Check it has arrived in your wallet, then accept the delivery to release the payment."
        : "The seller has delivered. Check everything matches the agreed terms, then accept the delivery or open a dispute.",
      txId: p.tx._id,
    });
  },
});

/** Buyer accepts: the deal moves to the admin release queue. */
export const accept = mutation({
  args: { txId: v.id("transactions") },
  handler: async (ctx, { txId }) => {
    const p = await requireParty(ctx, txId);
    await assertNotMaintenance(ctx);
    if (p.role !== "buyer") fail("FORBIDDEN", "Only the buyer accepts the delivery.");
    await applyTransition(ctx, p.tx, "accept_delivery", { actor: "buyer", userId: p.user._id });
    await notifyUser(ctx, p.otherId, {
      type: "delivery_accepted",
      title: `Accepted: ${p.tx.title}`,
      body: "The buyer accepted your delivery. Our team will review and send your payout to your locked wallet.",
      txId,
    });
    await alertAdmins(ctx, {
      kind: "release_queue",
      title: `Ready to release: ${p.tx.ref}`,
      body: `The buyer accepted the delivery of "${p.tx.title}". It's waiting in the release queue.`,
      link: "/admin/queue",
      txId,
    });
  },
});

/** Either party opens a dispute after funding. The full dispute workspace arrives in M6. */
export const openDispute = mutation({
  args: {
    txId: v.id("transactions"),
    reason: v.union(v.literal("not_received"), v.literal("not_as_described"), v.literal("access_revoked"), v.literal("other")),
    description: v.string(),
  },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    const description = a.description.trim();
    if (description.length < 20 || description.length > 5000) fail("INVALID", "Explain the problem in 20–5,000 characters.");
    // A dispute supersedes a prepared (unpaid) settlement; once money has gone out it's too late.
    const prepared = (await settlementsOf(ctx, p.tx._id)).filter((r) => r.status !== "cancelled");
    if (prepared.some((r) => r.status === "paid")) fail("SETTLING", "The payout for this deal is already being sent, so it can't be disputed now. Contact support.");
    const now = Date.now();
    if (prepared.length) {
      await cancelPending(ctx, p.tx, prepared);
      p.tx.resolution = undefined;
    }
    await ctx.db.insert("disputes", { txId: p.tx._id, openedBy: p.user._id, reason: a.reason, description, status: "open", openedAt: now });
    await applyTransition(ctx, p.tx, "dispute", { actor: p.role, userId: p.user._id }, { data: { reason: a.reason } });
    await notifyUser(ctx, p.otherId, {
      type: "dispute_opened",
      title: `Dispute opened: ${p.tx.title}`,
      body: `@${p.user.username} opened a dispute. The funds stay locked while our team reviews both sides.`,
      txId: p.tx._id,
    });
    await alertAdmins(ctx, {
      kind: "dispute_opened",
      title: `Dispute opened: ${p.tx.ref}`,
      body: `@${p.user.username} (${p.role}) opened a dispute on "${p.tx.title}".`,
      link: "/admin/disputes",
      txId: p.tx._id,
    });
  },
});

/**
 * Buyer cancels after the seller missed the delivery window. Status stays `funded`;
 * the refund goes to the admin queue (M5) via `refundDue`.
 */
export const requestCancel = mutation({
  args: { txId: v.id("transactions"), reason: v.string() },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    if (p.role !== "buyer") fail("FORBIDDEN", "Only the buyer can cancel after a missed delivery.");
    if (p.tx.status !== "funded") fail("INVALID_STATE", "This deal can't be cancelled now.");
    if (!p.tx.deliveryDeadline || Date.now() <= p.tx.deliveryDeadline) fail("TOO_EARLY", "The seller's delivery window hasn't ended yet.");
    if (p.tx.cancelRequest) fail("INVALID_STATE", "You've already asked to cancel.");
    const reason = a.reason.trim().slice(0, 500) || "Seller didn't deliver in time.";
    const now = Date.now();
    await ctx.db.patch(p.tx._id, { cancelRequest: { by: p.user._id, at: now, reason }, refundDue: true, updatedAt: now });
    await logEvent(ctx, p.tx._id, "cancel_requested", { actor: "user", userId: p.user._id }, { reason });
    await checkCancellations(ctx, { ...p.tx, cancelRequest: { by: p.user._id, at: now, reason } });
    await notifyUser(ctx, p.otherId, {
      type: "cancel_requested",
      title: `Buyer cancelled: ${p.tx.title}`,
      body: "Your delivery window ended without delivery, so the buyer cancelled. Our team will review and refund the buyer.",
      txId: p.tx._id,
    });
  },
});
