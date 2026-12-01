import { v } from "convex/values";
import { query } from "./_generated/server";
import { activeTiers, computeFees } from "./lib/fees";
import { formatUnits, usdCentsToUnits } from "./lib/money";

const payerV = v.union(v.literal("buyer"), v.literal("seller"), v.literal("split"));

/** Public fee tiers in force now (for the Fees page). */
export const tiers = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("feeTiers").collect();
    return activeTiers(all).map((t) => ({
      fromUsdCents: t.fromUsdCents,
      toUsdCents: t.toUsdCents ?? null,
      pctBps: t.pctBps,
      minFeeUsdCents: t.minFeeUsdCents,
    }));
  },
});

/**
 * Public fee quote for the calculator. Returns USD figures plus a display-only crypto
 * estimate at the current price (the binding crypto amount is quoted at payment time).
 */
export const quote = query({
  args: { priceUsdCents: v.number(), assetKey: v.optional(v.string()), feePayer: payerV },
  handler: async (ctx, { priceUsdCents, assetKey, feePayer }) => {
    if (!Number.isInteger(priceUsdCents) || priceUsdCents <= 0) return { ok: false as const, error: "Enter an amount." };
    const all = await ctx.db.query("feeTiers").collect();
    const fees = computeFees(activeTiers(all), priceUsdCents, feePayer);
    if (!fees) return { ok: false as const, error: "No fee tier covers this amount." };

    let asset: null | { key: string; symbol: string; network: string } = null;
    let estimate: null | { buyerPays: string; sellerReceives: string; usdPerUnit: string } = null;
    if (assetKey) {
      const a = await ctx.db
        .query("assets")
        .withIndex("by_key", (q) => q.eq("key", assetKey))
        .unique();
      if (!a || !a.enabled) return { ok: false as const, error: "That asset isn't available." };
      if (priceUsdCents < a.minUsdCents || priceUsdCents > a.maxUsdCents) {
        return {
          ok: false as const,
          error: `For ${a.symbol} on ${a.network}, deals must be between $${(a.minUsdCents / 100).toLocaleString("en-US")} and $${(a.maxUsdCents / 100).toLocaleString("en-US")}.`,
        };
      }
      asset = { key: a.key, symbol: a.symbol, network: a.network };
      const price = await ctx.db
        .query("prices")
        .withIndex("by_coingeckoId", (q) => q.eq("coingeckoId", a.coingeckoId))
        .unique();
      if (price) {
        // Show at most 8 decimals: round the buyer's amount up and the seller's down.
        const step = 10n ** BigInt(a.decimals - Math.min(a.decimals, 8));
        const up = (u: bigint) => formatUnits(((u + step - 1n) / step) * step, a.decimals);
        const down = (u: bigint) => formatUnits((u / step) * step, a.decimals);
        estimate = {
          buyerPays: up(usdCentsToUnits(fees.buyerPaysUsdCents, price.usd, a.decimals)),
          sellerReceives: down(usdCentsToUnits(fees.sellerReceivesUsdCents, price.usd, a.decimals)),
          usdPerUnit: price.usd,
        };
      }
    }
    return { ok: true as const, ...fees, asset, estimate };
  },
});
