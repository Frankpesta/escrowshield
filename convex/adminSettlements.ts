import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { cancelPending, creditPrepared, prepareSettlement, settlementsOf } from "./lib/settlementStore";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { assertNotOwnDeal, loadAsset, loadTx, previewPlans, settleContext, settleKindsFor, settlementView, viewSettlements, userBrief } from "./lib/adminView";
import { formatUnits } from "./lib/money";
import { logEvent } from "./lib/transitions";

/**
 * Release & refund queue (plan M5, money model v3). Two steps, so nothing moves by accident:
 *  1. prepare — an admin picks release / refund / split; amounts come from the frozen quote.
 *  2. credit — the amounts are credited to the seller's and/or buyer's in-app balance and
 *     the deal settles. Users then withdraw, and each withdrawal is approved by an admin.
 */

type Kind = Doc<"settlements">["kind"];
const KIND_LABEL: Record<Kind, string> = {
  release: "Payout to seller's balance",
  refund: "Refund to buyer's balance",
  split_release: "Split: seller's share to balance",
  split_refund: "Split: buyer's share to balance",
  overpay_refund: "Overpayment back to buyer's balance",
  swap_delivery: "Swap: seller's coins to buyer's balance",
  swap_return: "Swap: seller's coins back to seller's balance",
};

async function queueRow(ctx: QueryCtx, tx: Doc<"transactions">) {
  const c = await settleContext(ctx, tx);
  const rows = (await settlementsOf(ctx, tx._id)).filter((s) => s.status !== "cancelled");
  return {
    id: tx._id,
    ref: tx.ref,
    title: tx.title,
    status: tx.status,
    category: tx.category,
    buyer: await userBrief(ctx, tx.buyerId),
    seller: await userBrief(ctx, tx.sellerId),
    asset: { key: c.asset.key, symbol: c.asset.symbol, network: c.asset.network, decimals: c.asset.decimals },
    priceUsdCents: tx.priceUsdCents,
    feeUsdCents: tx.feeUsdCents,
    received: formatUnits(c.received, c.asset.decimals),
    due: formatUnits(c.due, c.asset.decimals),
    refundDue: tx.refundDue,
    cancelRequest: tx.cancelRequest ? { at: tx.cancelRequest.at, reason: tx.cancelRequest.reason } : null,
    flags: tx.flags,
    kinds: settleKindsFor(tx.status),
    preview: await previewPlans(ctx, tx, c),
    settlements: (await viewSettlements(ctx, rows)).map((s) => ({ ...s, label: KIND_LABEL[s.kind] })),
    waitingSince: tx.updatedAt,
  };
}

/**
 * Deals that need a money decision or have prepared settlements waiting to be paid:
 * accepted (release), buyer-cancelled after a missed delivery (refund), underpaid (refund
 * or wait for top-up), disputed (release / refund / split). Held deals are listed separately.
 */
export const queue = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const byStatus = (s: Doc<"transactions">["status"]) =>
      ctx.db
        .query("transactions")
        .withIndex("by_status", (q) => q.eq("status", s))
        .take(300);
    const [accepted, funded, delivered, underpaid, disputed, held] = await Promise.all(
      (["accepted", "funded", "delivered", "underpaid", "disputed", "on_hold"] as const).map(byStatus),
    );
    const refunds = [...funded, ...delivered].filter((t) => t.refundDue);
    const oldest = (a: Doc<"transactions">, b: Doc<"transactions">) => a.updatedAt - b.updatedAt;
    const rows = async (list: Doc<"transactions">[]) => Promise.all(list.sort(oldest).map((t) => queueRow(ctx, t)));
    return {
      release: await rows(accepted),
      refund: await rows(refunds),
      underpaid: await rows(underpaid),
      disputed: await rows(disputed),
      held: held.sort(oldest).map((t) => ({ id: t._id, ref: t.ref, title: t.title, holdReason: t.holdReason ?? null, statusBeforeHold: t.statusBeforeHold ?? null, since: t.updatedAt })),
    };
  },
});

/** Every settlement row, newest first (the Settlements page). */
export const list = query({
  args: { status: v.optional(v.union(v.literal("pending"), v.literal("paid"), v.literal("cancelled"))), limit: v.optional(v.number()) },
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    const limit = Math.min(Math.max(a.limit ?? 100, 1), 500);
    const rows = a.status
      ? await ctx.db
          .query("settlements")
          .withIndex("by_status", (q) => q.eq("status", a.status!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("settlements").order("desc").take(limit);
    const assets = new Map<string, Doc<"assets">>();
    return await Promise.all(
      rows.map(async (s) => {
        const asset = assets.get(s.assetKey) ?? (await loadAsset(ctx, s.assetKey));
        assets.set(s.assetKey, asset);
        const tx = await ctx.db.get(s.txId);
        const paidBy = s.paidBy ? await ctx.db.get(s.paidBy) : null;
        const recipient = s.recipientId ? await ctx.db.get(s.recipientId) : null;
        return {
          ...settlementView(s, asset),
          label: KIND_LABEL[s.kind],
          symbol: asset.symbol,
          network: asset.network,
          tx: tx ? { id: tx._id, ref: tx.ref, title: tx.title, status: tx.status } : null,
          paidBy: paidBy?.username ?? null,
          recipient: recipient?.username ?? null,
        };
      }),
    );
  },
});

/** Step 1: compute and record what must be sent, where, and why. */
export const prepare = mutation({
  args: {
    txId: v.id("transactions"),
    kind: v.union(v.literal("release"), v.literal("refund"), v.literal("split")),
    /** Split only: the seller's share of the amount after fees, in percent (0–100, 2 decimals). */
    sellerPercent: v.optional(v.number()),
    reason: v.string(),
  },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const tx = await loadTx(ctx, a.txId);
    return await prepareSettlement(ctx, admin, tx, { kind: a.kind, sellerPercent: a.sellerPercent, reason: a.reason });
  },
});

/** Undo a prepared decision before anything is paid. */
export const cancelPrepared = mutation({
  args: { txId: v.id("transactions"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const tx = await loadTx(ctx, a.txId);
    assertNotOwnDeal(admin, tx);
    const rows = await settlementsOf(ctx, tx._id);
    if (rows.some((s) => s.status === "paid")) fail("PARTLY_PAID", "Part of this settlement is already paid. Finish it instead of cancelling.");
    const pending = rows.filter((s) => s.status === "pending");
    if (!pending.length) fail("INVALID_STATE", "There's no prepared settlement to cancel.");
    await cancelPending(ctx, tx, pending);
    // A withdrawn dispute decision sends the dispute back to the admin queue.
    const d = await ctx.db.query("disputes").withIndex("by_tx", (q) => q.eq("txId", tx._id)).order("desc").first();
    if (d && d.status === "deciding") await ctx.db.patch(d._id, { status: "open", outcome: undefined });
    await logEvent(ctx, tx._id, "settlement_cancelled", { actor: "admin", userId: admin.user._id }, { reason });
    await audit(ctx, admin, {
      action: "settlement.cancel",
      entityType: "transaction",
      entityId: tx._id,
      before: { rows: pending.map((s) => ({ id: s._id, kind: s.kind, amount: s.amount })) },
      after: { status: "cancelled" },
      reason,
    });
  },
});

/**
 * Step 2: credit the prepared amounts to the parties' in-app balances and settle the deal.
 * Crypto leaves the company wallet later, when an admin approves a withdrawal.
 */
export const credit = mutation({
  args: { txId: v.id("transactions") },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const tx = await loadTx(ctx, a.txId);
    await creditPrepared(ctx, admin, tx);
    return { settled: true };
  },
});
