import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail, type AuthedAdmin } from "./auth";
import { audit, requireReason } from "./audit";
import { settleContext, settleKindsFor, assertNotOwnDeal } from "./adminView";
import { planSettlement, type SettleKind } from "./settlement";
import { logEvent } from "./transitions";

/** Settlement rows of one deal (all statuses), in the order they were prepared. */
export async function settlementsOf(ctx: QueryCtx, txId: Id<"transactions">) {
  const rows = await ctx.db
    .query("settlements")
    .withIndex("by_tx_kind", (q) => q.eq("txId", txId))
    .collect();
  return rows.sort((a, b) => a._creationTime - b._creationTime);
}

/** Cancel unpaid settlement rows and clear the deal's decision. */
export async function cancelPending(ctx: MutationCtx, tx: Doc<"transactions">, pending: Doc<"settlements">[]) {
  for (const s of pending) await ctx.db.patch(s._id, { status: "cancelled" });
  await ctx.db.patch(tx._id, { resolution: undefined, updatedAt: Date.now() });
}

type Kind = Doc<"settlements">["kind"];

/**
 * Compute and record what must be sent, where and why (release queue and dispute
 * decisions share this). Amounts come from the frozen quote, destinations from the
 * locked addresses only.
 */
export async function prepareSettlement(
  ctx: MutationCtx,
  admin: AuthedAdmin,
  tx: Doc<"transactions">,
  a: { kind: SettleKind; sellerPercent?: number; reason: string },
): Promise<{ settlementIds: Id<"settlements">[] }> {
    assertNotOwnDeal(admin, tx);
    const reason = requireReason(a.reason);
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
}
