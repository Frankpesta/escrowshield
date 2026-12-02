import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

/** Settlement rows of one deal (all statuses). */
export async function settlementsOf(ctx: QueryCtx, txId: Id<"transactions">) {
  return await ctx.db
    .query("settlements")
    .withIndex("by_tx_kind", (q) => q.eq("txId", txId))
    .collect();
}

/** Cancel unpaid settlement rows and clear the deal's decision. */
export async function cancelPending(ctx: MutationCtx, tx: Doc<"transactions">, pending: Doc<"settlements">[]) {
  for (const s of pending) await ctx.db.patch(s._id, { status: "cancelled" });
  await ctx.db.patch(tx._id, { resolution: undefined, updatedAt: Date.now() });
}
