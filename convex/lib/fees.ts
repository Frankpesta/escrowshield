/** Fee maths (§2 rule 2): one percentage from the tier the USD price falls in, with a minimum fee. */

export type FeeTier = {
  fromUsdCents: number;
  toUsdCents?: number;
  pctBps: number;
  minFeeUsdCents: number;
  effectiveFrom: number;
};

export type FeePayer = "buyer" | "seller" | "split";

/**
 * The fee schedule in force at `at`. A schedule is every tier row sharing one `effectiveFrom`;
 * the latest schedule that has started replaces the previous one completely, so a new schedule
 * can add, change or remove bands. Deals keep the fee computed when their terms were set.
 */
export function activeTiers(all: FeeTier[], at = Date.now()): FeeTier[] {
  let version = -Infinity;
  for (const t of all) if (t.effectiveFrom <= at && t.effectiveFrom > version) version = t.effectiveFrom;
  return all.filter((t) => t.effectiveFrom === version).sort((a, b) => a.fromUsdCents - b.fromUsdCents);
}

/** Problems with a proposed schedule (bands must start at $0, be contiguous, and end open). */
export function scheduleProblem(bands: Omit<FeeTier, "effectiveFrom">[]): string | null {
  if (bands.length === 0) return "Add at least one fee band.";
  if (bands.length > 10) return "Use at most 10 fee bands.";
  const sorted = [...bands].sort((a, b) => a.fromUsdCents - b.fromUsdCents);
  if (sorted[0].fromUsdCents !== 0) return "The first band must start at $0.";
  for (const [i, b] of sorted.entries()) {
    const last = i === sorted.length - 1;
    if (!Number.isInteger(b.pctBps) || b.pctBps < 0 || b.pctBps > 2_000) return "Fee rates must be between 0% and 20%.";
    if (!Number.isInteger(b.minFeeUsdCents) || b.minFeeUsdCents < 0 || b.minFeeUsdCents > 100_000_00) return "Minimum fees must be between $0 and $100,000.";
    if (last) {
      if (b.toUsdCents !== undefined) return "The last band must have no upper limit.";
    } else {
      if (b.toUsdCents === undefined || b.toUsdCents <= b.fromUsdCents) return "Each band must end above where it starts.";
      if (b.toUsdCents !== sorted[i + 1].fromUsdCents) return "Bands must follow on with no gaps or overlaps.";
    }
  }
  return null;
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
