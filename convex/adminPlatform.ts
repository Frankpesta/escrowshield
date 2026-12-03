import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { activeTiers, scheduleProblem } from "./lib/fees";
import { PLACEHOLDER_ADDRESS } from "./lib/txRules";

/** Admin Platform modules (spec §6, plan M7): crypto assets and the fee schedule. */

// ───────────────────────── Assets ─────────────────────────

export const assets = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("assets").collect();
    const prices = new Map((await ctx.db.query("prices").collect()).map((p) => [p.coingeckoId, p]));
    const waiting = (await ctx.db.query("transactions").withIndex("by_status", (q) => q.eq("status", "awaiting_payment")).take(2000)).reduce<Record<string, number>>(
      (m, t) => ((m[t.assetKey] = (m[t.assetKey] ?? 0) + 1), m),
      {},
    );
    return rows
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((a) => {
        const p = prices.get(a.coingeckoId);
        return {
          key: a.key,
          symbol: a.symbol,
          name: a.name,
          network: a.network,
          enabled: a.enabled,
          receivingAddress: a.receivingAddress === PLACEHOLDER_ADDRESS ? null : a.receivingAddress,
          receivingMemo: a.receivingMemo ?? null,
          memoRequired: a.memoRequired,
          minUsdCents: a.minUsdCents,
          maxUsdCents: a.maxUsdCents,
          addressUrl: a.receivingAddress === PLACEHOLDER_ADDRESS ? null : a.explorerAddressUrl.replace("{address}", a.receivingAddress),
          usd: p?.usd ?? null,
          priceUpdatedAt: p?.updatedAt ?? null,
          awaitingPayment: waiting[a.key] ?? 0,
          updatedAt: a.updatedAt,
        };
      });
  },
});

/**
 * Changes take effect for new payment pages. Deals that already show a payment address keep
 * the address copied onto the deal, so changing it never redirects a payment in progress.
 */
export const updateAsset = mutation({
  args: {
    key: v.string(),
    enabled: v.optional(v.boolean()),
    receivingAddress: v.optional(v.string()),
    receivingMemo: v.optional(v.string()),
    minUsdCents: v.optional(v.number()),
    maxUsdCents: v.optional(v.number()),
    reason: v.string(),
  },
  handler: async (ctx, { key, reason: rawReason, ...a }) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(rawReason);
    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const patch: Record<string, unknown> = {};
    if (a.enabled !== undefined) patch.enabled = a.enabled;
    if (a.receivingAddress !== undefined) {
      const addr = a.receivingAddress.trim();
      if (!new RegExp(asset.addressRegex).test(addr)) fail("INVALID_ADDRESS", `That isn't a valid ${asset.symbol} address on ${asset.network}.`);
      patch.receivingAddress = addr;
    }
    if (a.receivingMemo !== undefined) {
      const memo = a.receivingMemo.trim();
      if (memo.length > 100) fail("INVALID", "The memo/tag is too long.");
      patch.receivingMemo = memo || undefined;
    }
    const min = a.minUsdCents ?? asset.minUsdCents;
    const max = a.maxUsdCents ?? asset.maxUsdCents;
    if (a.minUsdCents !== undefined || a.maxUsdCents !== undefined) {
      if (![min, max].every((n) => Number.isInteger(n) && n > 0)) fail("INVALID", "Limits must be whole cents above zero.");
      if (min < 100) fail("INVALID", "The minimum deal must be at least $1.");
      if (max <= min) fail("INVALID", "The maximum must be above the minimum.");
      if (max > 100_000_000_00) fail("INVALID", "The maximum can't exceed $100,000,000.");
      patch.minUsdCents = min;
      patch.maxUsdCents = max;
    }
    const memoAfter = "receivingMemo" in patch ? patch.receivingMemo : asset.receivingMemo;
    if ((patch.enabled ?? asset.enabled) && asset.memoRequired && !memoAfter) fail("INVALID", `${asset.symbol} on ${asset.network} needs a receiving memo/tag before it can be enabled.`);
    const addressAfter = String(patch.receivingAddress ?? asset.receivingAddress);
    if (patch.enabled === true && addressAfter === PLACEHOLDER_ADDRESS && process.env.DEV_ALLOW_PLACEHOLDER_ADDRESSES !== "true") {
      fail("INVALID_ADDRESS", "Set a real receiving address before enabling this asset.");
    }
    if (Object.keys(patch).length === 0) return;
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (asset as Record<string, unknown>)[k]]));
    await ctx.db.patch(asset._id, { ...patch, updatedAt: Date.now() });
    await audit(ctx, admin, { action: "asset.update", entityType: "asset", entityId: key, before, after: patch, reason });
  },
});

// ───────────────────────── Fees ─────────────────────────

export const feeSchedules = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const all = await ctx.db.query("feeTiers").collect();
    const now = Date.now();
    const current = activeTiers(all, now);
    const currentFrom = current[0]?.effectiveFrom ?? null;
    const versions = [...new Set(all.map((t) => t.effectiveFrom))].sort((a, b) => b - a);
    const band = (t: (typeof all)[number]) => ({ fromUsdCents: t.fromUsdCents, toUsdCents: t.toUsdCents ?? null, pctBps: t.pctBps, minFeeUsdCents: t.minFeeUsdCents });
    const of = (from: number) => all.filter((t) => t.effectiveFrom === from).sort((a, b) => a.fromUsdCents - b.fromUsdCents).map(band);
    return {
      current: currentFrom === null ? null : { effectiveFrom: currentFrom, bands: of(currentFrom) },
      upcoming: versions.filter((f) => f > now).reverse().map((f) => ({ effectiveFrom: f, bands: of(f) })),
      past: versions.filter((f) => f <= now && f !== currentFrom).slice(0, 10).map((f) => ({ effectiveFrom: f, bands: of(f) })),
    };
  },
});

const bandV = v.object({ fromUsdCents: v.number(), toUsdCents: v.optional(v.number()), pctBps: v.number(), minFeeUsdCents: v.number() });

/**
 * Publishes a whole new schedule from `effectiveFrom` (now, or a future time). It applies to
 * deals whose terms are set from then on; existing deals keep their fee.
 */
export const publishFees = mutation({
  args: { bands: v.array(bandV), effectiveFrom: v.optional(v.number()), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const problem = scheduleProblem(a.bands);
    if (problem) fail("INVALID", problem);
    const now = Date.now();
    const from = a.effectiveFrom ?? now;
    if (from < now - 60_000) fail("INVALID", "A new fee schedule can't start in the past.");
    if (from > now + 365 * 86_400_000) fail("INVALID", "Schedule fee changes at most a year ahead.");
    if ((await ctx.db.query("feeTiers").withIndex("by_effective", (q) => q.eq("effectiveFrom", from)).first())) fail("INVALID", "A schedule already starts at that time.");
    for (const b of a.bands) await ctx.db.insert("feeTiers", { ...b, effectiveFrom: from });
    const before = activeTiers(await ctx.db.query("feeTiers").collect(), now - 1).map((t) => ({ fromUsdCents: t.fromUsdCents, pctBps: t.pctBps, minFeeUsdCents: t.minFeeUsdCents }));
    await audit(ctx, admin, { action: "fees.publish", entityType: "feeSchedule", entityId: String(from), before, after: { effectiveFrom: from, bands: a.bands }, reason });
  },
});

/** Withdraw a schedule that hasn't started yet. */
export const cancelScheduledFees = mutation({
  args: { effectiveFrom: v.number(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    if (a.effectiveFrom <= Date.now()) fail("INVALID_STATE", "That schedule is already in force. Publish a new one instead.");
    const rows = await ctx.db.query("feeTiers").withIndex("by_effective", (q) => q.eq("effectiveFrom", a.effectiveFrom)).collect();
    if (rows.length === 0) fail("NOT_FOUND", "Schedule not found.");
    for (const r of rows) await ctx.db.delete(r._id);
    await audit(ctx, admin, { action: "fees.cancel_scheduled", entityType: "feeSchedule", entityId: String(a.effectiveFrom), before: rows.map((r) => ({ fromUsdCents: r.fromUsdCents, pctBps: r.pctBps })), reason });
  },
});
