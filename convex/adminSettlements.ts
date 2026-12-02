import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { cancelPending, settlementsOf } from "./lib/settlementStore";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { loadAsset, loadTx, parseAdminAmount, previewPlans, settleContext, settleKindsFor, settlementView, userBrief } from "./lib/adminView";
import { formatUnits } from "./lib/money";
import { notifyUser } from "./lib/notify";
import { planSettlement, type SettleKind } from "./lib/settlement";
import { applyTransition, logEvent } from "./lib/transitions";
import { isValidTxHash } from "./lib/txRules";

/**
 * Release & refund queue (plan M5). Two steps, so nothing is paid by accident:
 *  1. prepare — an admin picks release / refund / split; the amounts and destinations are
 *     computed from the frozen quote and the LOCKED addresses (never typed in).
 *  2. mark paid — after sending the crypto from the company wallet, the admin records the
 *     tx hash per settlement row. When the last row is paid the deal completes / refunds.
 * A settlement row can be paid once; a tx hash can be used once.
 */

type Kind = Doc<"settlements">["kind"];
const KIND_LABEL: Record<Kind, string> = {
  release: "Payout to seller",
  refund: "Refund to buyer",
  split_release: "Split: seller share",
  split_refund: "Split: buyer share",
  overpay_refund: "Overpayment refund to buyer",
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
    sellerPayoutAddress: tx.sellerPayoutAddress ?? null,
    buyerRefundAddress: tx.buyerRefundAddress ?? null,
    kinds: settleKindsFor(tx.status),
    preview: previewPlans(tx, c),
    settlements: rows.map((s) => ({ ...settlementView(s, c.asset), label: KIND_LABEL[s.kind] })),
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
        return {
          ...settlementView(s, asset),
          label: KIND_LABEL[s.kind],
          symbol: asset.symbol,
          network: asset.network,
          tx: tx ? { id: tx._id, ref: tx.ref, title: tx.title, status: tx.status } : null,
          paidBy: paidBy?.username ?? null,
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
    const reason = requireReason(a.reason);
    const tx = await loadTx(ctx, a.txId);
    if (!settleKindsFor(tx.status).includes(a.kind)) {
      fail("INVALID_STATE", `A ${a.kind} isn't possible while the deal is ${tx.status.replace(/_/g, " ")}.`);
    }
    const existing = (await settlementsOf(ctx, tx._id)).filter((s) => s.status !== "cancelled");
    if (existing.length) fail("ALREADY_PREPARED", "Settlement is already prepared for this deal. Cancel it first to change the decision.");

    let sellerBps = 0;
    if (a.kind === "split") {
      const pct = a.sellerPercent;
      if (pct === undefined || !Number.isFinite(pct) || pct <= 0 || pct >= 100) fail("INVALID", "For a split, give the seller a share between 0 and 100%.");
      sellerBps = Math.round(pct * 100);
    }

    const c = await settleContext(ctx, tx);
    if (c.received <= 0n) fail("NOTHING_RECEIVED", "No payment has been confirmed on this deal.");
    let plan;
    try {
      plan = planSettlement(a.kind, c, sellerBps);
    } catch (e) {
      fail("INVALID", (e as Error).message);
    }

    const toSeller = () => tx.sellerPayoutAddress ?? fail("NO_ADDRESS", "The seller has no locked payout address.");
    const toBuyer = () => tx.buyerRefundAddress ?? fail("NO_ADDRESS", "The buyer has no locked refund address.");
    const rows: { kind: Kind; amount: bigint; destination: string; memo?: string }[] = [];
    if (a.kind === "release") rows.push({ kind: "release", amount: plan.toSeller, destination: toSeller(), memo: tx.sellerPayoutMemo });
    if (a.kind === "refund") rows.push({ kind: "refund", amount: plan.toBuyer, destination: toBuyer(), memo: tx.buyerRefundMemo });
    if (a.kind === "split") {
      rows.push({ kind: "split_release", amount: plan.toSeller, destination: toSeller(), memo: tx.sellerPayoutMemo });
      rows.push({ kind: "split_refund", amount: plan.toBuyer, destination: toBuyer(), memo: tx.buyerRefundMemo });
    }
    if (plan.overpayRefund > 0n) rows.push({ kind: "overpay_refund", amount: plan.overpayRefund, destination: toBuyer(), memo: tx.buyerRefundMemo });
    const payable = rows.filter((r) => r.amount > 0n);
    if (!payable.length) fail("INVALID", "There's nothing to send for this decision.");

    const now = Date.now();
    const ids: Id<"settlements">[] = [];
    for (const r of payable) {
      ids.push(
        await ctx.db.insert("settlements", {
          kind: r.kind,
          txId: tx._id,
          assetKey: c.asset.key,
          amount: r.amount.toString(),
          destination: r.destination,
          destinationMemo: r.memo,
          reason,
          status: "pending",
          createdBy: admin.user._id,
          createdAt: now,
        }),
      );
    }
    await ctx.db.patch(tx._id, { resolution: a.kind, updatedAt: now });
    const summary = payable.map((r) => ({ kind: r.kind, amount: r.amount.toString(), destination: r.destination }));
    await logEvent(ctx, tx._id, "settlement_prepared", { actor: "admin", userId: admin.user._id }, { decision: a.kind, sellerBps: a.kind === "split" ? sellerBps : undefined });
    await audit(ctx, admin, {
      action: "settlement.prepare",
      entityType: "transaction",
      entityId: tx._id,
      before: { status: tx.status },
      after: { decision: a.kind, sellerBps: a.kind === "split" ? sellerBps : undefined, platformFee: plan.platformFee.toString(), rows: summary },
      reason,
    });
    return { settlementIds: ids };
  },
});

/** Undo a prepared decision before anything is paid. */
export const cancelPrepared = mutation({
  args: { txId: v.id("transactions"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const tx = await loadTx(ctx, a.txId);
    const rows = await settlementsOf(ctx, tx._id);
    if (rows.some((s) => s.status === "paid")) fail("PARTLY_PAID", "Part of this settlement is already paid. Finish it instead of cancelling.");
    const pending = rows.filter((s) => s.status === "pending");
    if (!pending.length) fail("INVALID_STATE", "There's no prepared settlement to cancel.");
    await cancelPending(ctx, tx, pending);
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

/** Step 2: the admin sent the crypto; record the hash. The last row settles the deal. */
export const markPaid = mutation({
  args: { settlementId: v.id("settlements"), txHash: v.string(), networkFee: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const s = await ctx.db.get(a.settlementId);
    if (!s) fail("NOT_FOUND", "Settlement not found.");
    if (s.status === "paid") fail("ALREADY_PAID", "This settlement is already marked paid.");
    if (s.status === "cancelled") fail("CANCELLED", "This settlement was cancelled.");
    const tx = await loadTx(ctx, s.txId);
    if (tx.status === "on_hold") fail("ON_HOLD", "The deal is on hold. Release the hold before paying.");
    const asset = await loadAsset(ctx, s.assetKey);
    const hash = a.txHash.trim();
    if (!isValidTxHash(asset, hash)) fail("INVALID_HASH", `That doesn't look like a ${asset.network} transaction hash.`);
    const usedBySettlement = await ctx.db
      .query("settlements")
      .withIndex("by_txHash", (q) => q.eq("txHash", hash))
      .first();
    const usedByPayment = await ctx.db
      .query("transactions")
      .withIndex("by_paymentTxHash", (q) => q.eq("paymentTxHash", hash))
      .first();
    const usedInLedger = await ctx.db
      .query("holdingsLedger")
      .withIndex("by_refId", (q) => q.eq("refId", hash))
      .first();
    if (usedBySettlement || usedByPayment || usedInLedger) fail("HASH_USED", "That transaction hash is already recorded. Each transfer can only be recorded once.");
    const networkFee = a.networkFee?.trim() ? parseAdminAmount(a.networkFee, asset.decimals) : undefined;
    if (networkFee !== undefined && networkFee >= BigInt(s.amount)) fail("INVALID_AMOUNT", "The network fee can't be more than the amount sent.");

    const now = Date.now();
    await ctx.db.patch(s._id, { status: "paid", paidBy: admin.user._id, paidAt: now, txHash: hash, networkFee: networkFee?.toString() });
    await ctx.db.insert("holdingsLedger", {
      assetKey: asset.key,
      direction: "out",
      amount: s.amount,
      txId: tx._id,
      refType: "settlement",
      refId: hash,
      note: s.kind,
      at: now,
    });

    const rows = (await settlementsOf(ctx, tx._id)).filter((r) => r.status !== "cancelled");
    const stillPending = rows.filter((r) => r._id !== s._id && r.status === "pending");
    const fmt = (units: string) => `${formatUnits(units, asset.decimals)} ${asset.symbol}`;
    let settled = false;

    if (stillPending.length === 0) {
      const paid = rows.map((r) => (r._id === s._id ? { ...r, txHash: hash } : r));
      const payout = paid.find((r) => r.kind === "release" || r.kind === "split_release");
      const refund = paid.find((r) => r.kind === "refund" || r.kind === "split_refund") ?? paid.find((r) => r.kind === "overpay_refund");
      const decision = tx.resolution as SettleKind | undefined;
      if (decision === "refund") {
        await applyTransition(ctx, tx, "mark_refunded", { actor: "admin", userId: admin.user._id }, {
          patch: { refundTxHash: refund?.txHash, refundAmount: refund?.amount, refundDue: false },
          data: { txHash: refund?.txHash, amount: refund?.amount },
        });
      } else {
        await applyTransition(ctx, tx, "mark_released", { actor: "admin", userId: admin.user._id }, {
          patch: {
            payoutTxHash: payout?.txHash,
            payoutAmount: payout?.amount,
            refundTxHash: refund?.txHash,
            refundAmount: refund?.amount,
            refundDue: false,
          },
          data: { decision, payoutTxHash: payout?.txHash, refundTxHash: refund?.txHash },
        });
        for (const id of [tx.sellerId, tx.buyerId]) {
          const u = id && (await ctx.db.get(id));
          if (u) await ctx.db.patch(u._id, { completedCount: u.completedCount + 1 });
        }
      }
      // A disputed deal that settles closes its dispute with the decision taken.
      const dispute = await ctx.db
        .query("disputes")
        .withIndex("by_tx", (q) => q.eq("txId", tx._id))
        .order("desc")
        .first();
      if (dispute && dispute.status !== "resolved" && decision) {
        await ctx.db.patch(dispute._id, {
          status: "resolved",
          outcome: decision,
          decidedBy: admin.user._id,
          resolvedAt: now,
          splitSellerAmount: decision === "split" ? payout?.amount : undefined,
          splitBuyerAmount: decision === "split" ? paid.find((r) => r.kind === "split_refund")?.amount : undefined,
        });
      }
      settled = true;
    } else {
      await logEvent(ctx, tx._id, "settlement_paid", { actor: "admin", userId: admin.user._id }, { kind: s.kind, txHash: hash });
    }

    await audit(ctx, admin, {
      action: "settlement.mark_paid",
      entityType: "settlement",
      entityId: s._id,
      before: { status: "pending" },
      after: { status: "paid", txHash: hash, amount: s.amount, kind: s.kind, txId: tx._id, dealSettled: settled },
    });

    // Tell each recipient about their transfer.
    const recipient = s.kind === "release" || s.kind === "split_release" ? tx.sellerId : tx.buyerId;
    const what = s.kind === "release" || s.kind === "split_release" ? "Your payout" : s.kind === "overpay_refund" ? "Your overpayment refund" : "Your refund";
    await notifyUser(ctx, recipient, {
      type: "settlement_paid",
      title: `${what} was sent: ${tx.title}`,
      body: `We sent ${fmt(s.amount)} to ${s.destination}. Transaction hash: ${hash}`,
      txId: tx._id,
    });
    if (settled) {
      const other = recipient === tx.sellerId ? tx.buyerId : tx.sellerId;
      await notifyUser(ctx, other, {
        type: tx.resolution === "refund" ? "deal_refunded" : "deal_completed",
        title: `${tx.resolution === "refund" ? "Deal refunded" : "Deal settled"}: ${tx.title}`,
        body: tx.resolution === "refund" ? "The buyer has been refunded and the deal is closed." : "The deal is settled and closed. Thanks for using EscrowShield.",
        txId: tx._id,
      });
    }
    return { settled };
  },
});
