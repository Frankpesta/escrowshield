import type { QueryCtx } from "../_generated/server";

/**
 * True when a blockchain tx hash is already recorded anywhere: a buyer payment, a pending
 * seller swap deposit, a confirmed transfer in the holdings ledger, a withdrawal or a legacy
 * settlement. Each on-chain transfer can be recorded once.
 */
export async function hashRecorded(ctx: QueryCtx, hash: string): Promise<boolean> {
  return !!(
    (await ctx.db.query("transactions").withIndex("by_paymentTxHash", (q) => q.eq("paymentTxHash", hash)).first()) ||
    (await ctx.db.query("transactions").withIndex("by_sellerDepositPending", (q) => q.eq("sellerDeposit.pendingTxHash", hash)).first()) ||
    (await ctx.db.query("holdingsLedger").withIndex("by_refId", (q) => q.eq("refId", hash)).first()) ||
    (await ctx.db.query("withdrawals").withIndex("by_txHash", (q) => q.eq("txHash", hash)).first()) ||
    (await ctx.db.query("settlements").withIndex("by_txHash", (q) => q.eq("txHash", hash)).first())
  );
}
