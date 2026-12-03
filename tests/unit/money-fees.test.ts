import { describe, expect, it } from "vitest";
import { activeTiers, computeFees, scheduleProblem, tierFor, type FeeTier } from "../../convex/lib/fees";
import { formatUnits, parseDecimal, unitsToUsdCents, usdCentsToUnits } from "../../convex/lib/money";

describe("money", () => {
  it("parses and formats decimals without floats", () => {
    expect(parseDecimal("1.5", 6)).toBe(1_500_000n);
    expect(parseDecimal("0.000001", 6)).toBe(1n);
    expect(parseDecimal("12", 2)).toBe(1200n);
    expect(() => parseDecimal("1e5", 6)).toThrow();
    expect(() => parseDecimal("-1", 6)).toThrow();
    expect(formatUnits(1_500_000n, 6)).toBe("1.5");
    expect(formatUnits("9849000000", 6)).toBe("9849");
    expect(formatUnits(1n, 18)).toBe("0.000000000000000001");
    expect(formatUnits(1_500_000n, 6, 2)).toBe("1.50");
  });

  it("converts USD cents to base units, rounding up (never under-collects)", () => {
    // $100 at $1/USDT (6 decimals) = 100 USDT exactly
    expect(usdCentsToUnits(10_000, "1", 6)).toBe(100_000_000n);
    // $100 at $0.9991/USDT → 100.090081... rounded up
    const units = usdCentsToUnits(10_000, "0.9991", 6);
    expect(units).toBe(100_090_082n);
    expect(unitsToUsdCents(units, "0.9991", 6)).toBeGreaterThanOrEqual(10_000);
    // $2,540.63 at $60,000/BTC (8 decimals) = 0.04234383... BTC
    expect(usdCentsToUnits(254_063, "60000", 8)).toBe(4_234_384n);
    // 18-decimal asset stays exact
    expect(usdCentsToUnits(100, "2000", 18)).toBe(500_000_000_000_000n);
  });

  it("rejects invalid inputs", () => {
    expect(() => usdCentsToUnits(1.5, "1", 6)).toThrow();
    expect(() => usdCentsToUnits(-1, "1", 6)).toThrow();
    expect(() => usdCentsToUnits(100, "0", 6)).toThrow();
  });
});

const TIERS: FeeTier[] = [
  { fromUsdCents: 0, toUsdCents: 500_000, pctBps: 325, minFeeUsdCents: 1_000, effectiveFrom: 0 },
  { fromUsdCents: 500_000, toUsdCents: 5_000_000, pctBps: 250, minFeeUsdCents: 1_000, effectiveFrom: 0 },
  { fromUsdCents: 5_000_000, pctBps: 150, minFeeUsdCents: 1_000, effectiveFrom: 0 },
];

describe("fees", () => {
  it("picks the tier by USD band (upper bound exclusive)", () => {
    expect(tierFor(TIERS, 499_999)?.pctBps).toBe(325);
    expect(tierFor(TIERS, 500_000)?.pctBps).toBe(250);
    expect(tierFor(TIERS, 100_000_000)?.pctBps).toBe(150);
  });

  it("applies the minimum fee", () => {
    const f = computeFees(TIERS, 10_000, "buyer")!; // 3.25% of $100 = $3.25 < $10 min
    expect(f.feeUsdCents).toBe(1_000);
    expect(f.buyerPaysUsdCents).toBe(11_000);
    expect(f.sellerReceivesUsdCents).toBe(10_000);
  });

  it("splits fees so the parts always add up", () => {
    const f = computeFees(TIERS, 250_000, "split")!;
    expect(f.feeUsdCents).toBe(8_125);
    expect(f.buyerFeeUsdCents + f.sellerFeeUsdCents).toBe(f.feeUsdCents);
    expect(f.buyerFeeUsdCents).toBe(4_063);
    expect(f.buyerPaysUsdCents - f.sellerReceivesUsdCents).toBe(f.feeUsdCents);
  });

  it("charges the seller when the seller pays", () => {
    const f = computeFees(TIERS, 6_000_000, "seller")!;
    expect(f.feeUsdCents).toBe(90_000);
    expect(f.buyerPaysUsdCents).toBe(6_000_000);
    expect(f.sellerReceivesUsdCents).toBe(5_910_000);
  });

  it("uses the latest whole schedule in force, ignoring future ones", () => {
    const now = 1_000;
    const versions: FeeTier[] = [
      ...TIERS,
      // A later schedule with two bands replaces all three old ones.
      { fromUsdCents: 0, toUsdCents: 500_000, pctBps: 300, minFeeUsdCents: 1_000, effectiveFrom: 500 },
      { fromUsdCents: 500_000, pctBps: 200, minFeeUsdCents: 1_000, effectiveFrom: 500 },
      { fromUsdCents: 0, pctBps: 100, minFeeUsdCents: 1_000, effectiveFrom: 2_000 },
    ];
    const active = activeTiers(versions, now);
    expect(active).toHaveLength(2);
    expect(tierFor(active, 100_000)?.pctBps).toBe(300);
    expect(tierFor(active, 9_000_000)?.pctBps).toBe(200);
  });

  it("validates a proposed schedule", () => {
    const b = (fromUsdCents: number, toUsdCents?: number) => ({ fromUsdCents, toUsdCents, pctBps: 300, minFeeUsdCents: 1_000 });
    expect(scheduleProblem([b(0, 100_000), b(100_000)])).toBeNull();
    expect(scheduleProblem([])).toMatch(/at least one/);
    expect(scheduleProblem([b(100, 100_000), b(100_000)])).toMatch(/start at \$0/);
    expect(scheduleProblem([b(0, 100_000), b(200_000)])).toMatch(/no gaps/);
    expect(scheduleProblem([b(0, 100_000), b(100_000, 300_000)])).toMatch(/no upper limit/);
    expect(scheduleProblem([{ ...b(0), pctBps: 5_000 }])).toMatch(/0% and 20%/);
  });
});
