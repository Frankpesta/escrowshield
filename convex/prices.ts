import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery, query } from "./_generated/server";
import { internal } from "./_generated/api";

/**
 * Live USD prices from CoinGecko, refreshed every minute by a cron.
 * Optional COINGECKO_API_KEY (demo or pro) raises rate limits.
 */
export const refresh = internalAction({
  args: {},
  handler: async (ctx) => {
    const ids: string[] = await ctx.runQuery(internal.prices.trackedIds, {});
    if (ids.length === 0) return;
    const key = process.env.COINGECKO_API_KEY;
    const pro = process.env.COINGECKO_PLAN === "pro";
    const base = pro ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
    const url = `${base}/simple/price?ids=${encodeURIComponent(ids.join(","))}&vs_currencies=usd&include_24hr_change=true&precision=full`;
    const headers: Record<string, string> = { accept: "application/json" };
    if (key) headers[pro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      console.warn(`CoinGecko ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return;
    }
    const data = (await res.json()) as Record<string, { usd?: number; usd_24h_change?: number }>;
    const rows = Object.entries(data)
      .filter(([, p]) => typeof p.usd === "number" && p.usd > 0)
      .map(([coingeckoId, p]) => ({
        coingeckoId,
        // Number → plain decimal string (no exponent) for BigInt maths.
        usd: p.usd!.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 12 }),
        change24h: p.usd_24h_change,
      }));
    await ctx.runMutation(internal.prices.store, { rows });
  },
});

export const trackedIds = internalQuery({
  args: {},
  handler: async (ctx) => {
    const assets = await ctx.db.query("assets").collect();
    return [...new Set(assets.map((a) => a.coingeckoId))];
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
