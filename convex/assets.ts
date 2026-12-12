import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { PLACEHOLDER_ADDRESS } from "./lib/txRules";
import { fillPlaceholderDeals } from "./lib/placeholderDeals";

/** Public view of an asset: never exposes the receiving address. */
export const listEnabled = query({
  args: {},
  handler: async (ctx) => {
    const assets = await ctx.db
      .query("assets")
      .withIndex("by_enabled", (q) => q.eq("enabled", true))
      .collect();
    const prices = await ctx.db.query("prices").collect();
    const priceOf = new Map(prices.map((p) => [p.coingeckoId, p]));
    return assets.map((a) => {
      const p = priceOf.get(a.coingeckoId);
      return {
        key: a.key,
        symbol: a.symbol,
        name: a.name,
        network: a.network,
        decimals: a.decimals,
        minUsdCents: a.minUsdCents,
        maxUsdCents: a.maxUsdCents,
        memoRequired: a.memoRequired,
        addressRegex: a.addressRegex,
        usd: p?.usd ?? null,
        change24h: p?.change24h ?? null,
        priceUpdatedAt: p?.updatedAt ?? null,
      };
    });
  },
});

/**
 * CLI helper until the admin Assets module ships (M7):
 *   npx convex run assets:configure '{"key":"USDT_TRON","enabled":true,"receivingAddress":"T..."}'
 */
export const configure = internalMutation({
  args: {
    key: v.string(),
    enabled: v.optional(v.boolean()),
    receivingAddress: v.optional(v.string()),
    receivingMemo: v.optional(v.string()),
    minUsdCents: v.optional(v.number()),
    maxUsdCents: v.optional(v.number()),
  },
  handler: async (ctx, { key, ...patch }) => {
    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!asset) throw new Error(`Unknown asset ${key}`);
    const clean = Object.fromEntries(Object.entries(patch).filter(([, val]) => val !== undefined));
    await ctx.db.patch(asset._id, { ...clean, updatedAt: Date.now() });
    const address = patch.receivingAddress ?? asset.receivingAddress;
    const filled = address !== PLACEHOLDER_ADDRESS ? await fillPlaceholderDeals(ctx, key, address, patch.receivingMemo ?? asset.receivingMemo) : 0;
    await ctx.db.insert("auditLog", {
      actorType: "system",
      action: "asset.configure_cli",
      entityType: "asset",
      entityId: key,
      before: { enabled: asset.enabled, receivingAddress: asset.receivingAddress },
      after: { ...clean, ...(filled ? { dealsGivenAddress: filled } : {}) },
      at: Date.now(),
    });
  },
});
