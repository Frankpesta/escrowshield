import { usdCentsToUnits } from "./money";

/**
 * Settlement maths (plan §2, M5). All amounts are crypto base units (BigInt).
 *
 * Fee policy (v1 defaults — confirm with the business):
 *  - Release: the seller gets what was received minus the whole platform fee
 *    (buyer's share was inside the amount due; the seller's share is deducted).
 *  - Refund: the buyer gets back everything received, fee included.
 *  - Split: the platform fee is taken first, the rest is split by the admin's percentage.
 *  - Overpayment above the tolerance is refunded to the buyer on release / split.
 *    Within the tolerance it stays with the deal (dust).
 * Network fees the admin pays when sending are recorded on the settlement, not deducted here.
 */

export type SettleKind = "release" | "refund" | "split";

export type SettleInput = {
  received: bigint;
  due: bigint;
  /** Total platform fee (buyer + seller share) in base units at the frozen quote rate. */
  feeUnits: bigint;
  /** Overpayment tolerance in percent, e.g. 0.5. */
  tolerancePct: number;
};

export type SettlePlan = {
  toSeller: bigint;
  toBuyer: bigint;
  overpayRefund: bigint;
  platformFee: bigint;
};

/** Total fee in base units at the frozen quote rate (rounded up, like the amount due). */
export function feeInUnits(feeUsdCents: number, usdPerUnit: string, decimals: number): bigint {
  return feeUsdCents > 0 ? usdCentsToUnits(feeUsdCents, usdPerUnit, decimals) : 0n;
}

/** Excess over the amount due that must go back to the buyer (0 within tolerance). */
export function overpayment(received: bigint, due: bigint, tolerancePct: number): bigint {
  const excess = received - due;
  if (excess <= 0n) return 0n;
  // tolerance = due * pct / 100, in basis points to stay integer
  const tol = (due * BigInt(Math.round(tolerancePct * 100))) / 10_000n;
  return excess > tol ? excess : 0n;
}

/**
 * @param sellerBps for splits: the seller's share of the pool after fees, 0–10000.
 */
export function planSettlement(kind: SettleKind, i: SettleInput, sellerBps = 0): SettlePlan {
  if (i.received <= 0n) throw new Error("Nothing was received.");
  if (kind === "refund") {
    return { toSeller: 0n, toBuyer: i.received, overpayRefund: 0n, platformFee: 0n };
  }
  if (i.received < i.due) throw new Error("The deal is underpaid; only a refund is possible.");
  const overpayRefund = overpayment(i.received, i.due, i.tolerancePct);
  const kept = i.received - overpayRefund;
  const fee = i.feeUnits > kept ? kept : i.feeUnits;
  const pool = kept - fee;
  if (kind === "release") return { toSeller: pool, toBuyer: 0n, overpayRefund, platformFee: fee };
  if (!Number.isInteger(sellerBps) || sellerBps < 0 || sellerBps > 10_000) throw new Error("Split share must be 0–100%.");
  const toSeller = (pool * BigInt(sellerBps)) / 10_000n;
  return { toSeller, toBuyer: pool - toSeller, overpayRefund, platformFee: fee };
}
