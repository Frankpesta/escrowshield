/** Fee maths (§2 rule 2): one percentage from the tier the USD price falls in, with a minimum fee. */

export type FeeTier = {
  fromUsdCents: number;
  toUsdCents?: number;
  pctBps: number;
  minFeeUsdCents: number;
  effectiveFrom: number;
};

export type FeePayer = "buyer" | "seller" | "split";

/** Tiers in force at `at`: for each band start, the latest version effective on or before `at`. */
export function activeTiers(all: FeeTier[], at = Date.now()): FeeTier[] {
  const byStart = new Map<number, FeeTier>();
  for (const t of all) {
    if (t.effectiveFrom > at) continue;
    const cur = byStart.get(t.fromUsdCents);
    if (!cur || t.effectiveFrom > cur.effectiveFrom) byStart.set(t.fromUsdCents, t);
  }
  return [...byStart.values()].sort((a, b) => a.fromUsdCents - b.fromUsdCents);
}

export function tierFor(tiers: FeeTier[], priceUsdCents: number): FeeTier | null {
  return (
    tiers.find((t) => priceUsdCents >= t.fromUsdCents && (t.toUsdCents === undefined || priceUsdCents < t.toUsdCents)) ??
    null
  );
}

export type FeeBreakdown = {
  priceUsdCents: number;
  feeUsdCents: number;
  pctBps: number;
  buyerFeeUsdCents: number;
  sellerFeeUsdCents: number;
  buyerPaysUsdCents: number;
  sellerReceivesUsdCents: number;
};

export function computeFees(tiers: FeeTier[], priceUsdCents: number, payer: FeePayer): FeeBreakdown | null {
  const tier = tierFor(tiers, priceUsdCents);
  if (!tier) return null;
  const pctFee = Math.round((priceUsdCents * tier.pctBps) / 10_000);
  const fee = Math.max(pctFee, tier.minFeeUsdCents);
  const buyerFee = payer === "buyer" ? fee : payer === "seller" ? 0 : Math.ceil(fee / 2);
  const sellerFee = fee - buyerFee;
  return {
    priceUsdCents,
    feeUsdCents: fee,
    pctBps: tier.pctBps,
    buyerFeeUsdCents: buyerFee,
    sellerFeeUsdCents: sellerFee,
    buyerPaysUsdCents: priceUsdCents + buyerFee,
    sellerReceivesUsdCents: priceUsdCents - sellerFee,
  };
}
