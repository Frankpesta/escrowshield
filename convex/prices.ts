import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { fetchUsdPrice, type PriceTickers } from "./lib/priceSources";
import { buildQuote, QuoteError } from "./lib/quote";
import { formatUnits } from "./lib/money";

/**
 * Live USD prices from keyless public feeds (Coinbase, then Kraken, then OKX), refreshed every
 * minute by a cron. Rows are keyed by the asset's `coingeckoId`, which is kept as the
 * internal price id so several assets (e.g. USDT on Tron and BSC) share one price.
 */
export const refresh = internalAction({
  args: {},
  handler: async (ctx) => {
    const tracked = await ctx.runQuery(internal.prices.tracked, {});
    if (tracked.length === 0) return;
    const results = await Promise.all(
      tracked.map(async ({ coingeckoId, symbol, tickers }) => ({ coingeckoId, point: await fetchUsdPrice(symbol, tickers) })),
    );
    const rows = results.flatMap(({ coingeckoId, point }) =>
      point ? [{ coingeckoId, usd: point.usd, change24h: point.change24h }] : [],
    );
    if (rows.length > 0) await ctx.runMutation(internal.prices.store, { rows });
  },
});

/** One entry per price id, with the symbol used to look it up on the exchanges. */
export const tracked = internalQuery({
  args: {},
  handler: async (ctx) => {
    // Archived assets aren't priced; disabled ones are, so an admin can see the price before enabling.
    const assets = (await ctx.db.query("assets").collect()).filter((a) => !a.archivedAt);
    const byId = new Map<string, { symbol: string; tickers?: PriceTickers }>();
    for (const a of assets) if (!byId.has(a.coingeckoId)) byId.set(a.coingeckoId, { symbol: a.symbol, tickers: a.priceTickers });
    return [...byId].map(([coingeckoId, x]) => ({ coingeckoId, ...x }));
  },
});

export const store = internalMutation({
  args: {
    rows: v.array(v.object({ coingeckoId: v.string(), usd: v.string(), change24h: v.optional(v.number()) })),
  },
  handler: async (ctx, { rows }) => {
    const now = Date.now();
    for (const r of rows) {
      const existing = await ctx.db
        .query("prices")
        .withIndex("by_coingeckoId", (q) => q.eq("coingeckoId", r.coingeckoId))
        .unique();
      if (existing) await ctx.db.patch(existing._id, { usd: r.usd, change24h: r.change24h, updatedAt: now });
      else await ctx.db.insert("prices", { ...r, updatedAt: now });
    }
    // Prices no asset uses any more (a deleted asset) are dropped.
    const used = new Set((await ctx.db.query("assets").collect()).map((a) => a.coingeckoId));
    for (const p of await ctx.db.query("prices").collect()) if (!used.has(p.coingeckoId)) await ctx.db.delete(p._id);
  },
});

/** Public: current prices for the enabled assets (display only). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const prices = await ctx.db.query("prices").collect();
    return prices.map((p) => ({ coingeckoId: p.coingeckoId, usd: p.usd, change24h: p.change24h ?? null, updatedAt: p.updatedAt }));
  },
});

/**
 * Public quote preview: what `usdCents` costs in an asset right now, under the same rules
 * as a binding payment quote (15 minutes, refused on stale prices). Transactions build
 * their binding quote with `buildQuote` inside their own mutation (M4).
 */
export const preview = query({
  args: { assetKey: v.string(), usdCents: v.number() },
  handler: async (ctx, { assetKey, usdCents }) => {
    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", assetKey))
      .unique();
    if (!asset || !asset.enabled) return { ok: false as const, code: "NO_ASSET", error: "That asset isn't available." };
    const price = await ctx.db
      .query("prices")
      .withIndex("by_coingeckoId", (q) => q.eq("coingeckoId", asset.coingeckoId))
      .unique();
    try {
      const q = buildQuote({ usdCents, decimals: asset.decimals, price, now: Date.now() });
      return {
        ok: true as const,
        ...q,
        amountDueDisplay: formatUnits(q.amountDue, asset.decimals),
        symbol: asset.symbol,
        network: asset.network,
      };
    } catch (e) {
      if (e instanceof QuoteError) return { ok: false as const, code: e.code, error: e.message };
      throw e;
    }
  },
});
