import type { MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { PLACEHOLDER_ADDRESS } from "./txRules";

/** Deal statuses in which a payment or swap deposit can still be sent to Es-crow. */
const OPEN_FOR_PAYMENT = ["awaiting_payment", "payment_submitted", "underpaid", "funded"] as const;

/**
 * Deals that locked while the asset only had the placeholder get the real address, for the
 * buyer's payment and for a seller's swap deposit. Deals with a real address are never touched.
 */
export async function fillPlaceholderDeals(ctx: MutationCtx, assetKey: string, address: string, memo: string | undefined): Promise<number> {
  let n = 0;
  for (const status of OPEN_FOR_PAYMENT) {
    for (const tx of await ctx.db.query("transactions").withIndex("by_status", (q) => q.eq("status", status)).collect()) {
      const patch: Partial<Doc<"transactions">> = {};
      if (tx.assetKey === assetKey && tx.receivingAddress === PLACEHOLDER_ADDRESS) {
        patch.receivingAddress = address;
        patch.receivingMemo = memo;
      }
      const d = tx.sellerDeposit;
      if (d && d.assetKey === assetKey && d.receivingAddress === PLACEHOLDER_ADDRESS) {
        patch.sellerDeposit = { ...d, receivingAddress: address, receivingMemo: memo };
      }
      if (Object.keys(patch).length) {
        await ctx.db.patch(tx._id, { ...patch, updatedAt: Date.now() });
        n++;
      }
    }
  }
  return n;
}
