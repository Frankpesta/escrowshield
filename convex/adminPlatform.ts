import { v } from "convex/values";
import { action, internalQuery, mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { activeTiers, scheduleProblem } from "./lib/fees";
import { fetchUsdPrice } from "./lib/priceSources";
import { formatUnits } from "./lib/money";
import { QUOTE } from "./lib/quote";
import { TERMINAL } from "./lib/transitions";
import { PLACEHOLDER_ADDRESS } from "./lib/txRules";
import { fillPlaceholderDeals } from "./lib/placeholderDeals";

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
      .sort((a, b) => Number(!!a.archivedAt) - Number(!!b.archivedAt) || a.sortOrder - b.sortOrder)
      .map((a) => {
        const p = prices.get(a.coingeckoId);
        return {
          key: a.key,
          archived: !!a.archivedAt,
          decimals: a.decimals,
          withdrawMin: a.withdrawMinUnits ? formatUnits(a.withdrawMinUnits, a.decimals) : null,
          withdrawMax: a.withdrawMaxUnits ? formatUnits(a.withdrawMaxUnits, a.decimals) : null,
          priceTickers: a.priceTickers ?? null,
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
    if (patch.enabled === true) {
      if (asset.archivedAt) fail("INVALID_STATE", "Restore this asset before enabling it.");
      const price = await ctx.db.query("prices").withIndex("by_coingeckoId", (q) => q.eq("coingeckoId", asset.coingeckoId)).unique();
      if (!price || Date.now() - price.updatedAt > QUOTE.maxPriceAge) {
        fail("NO_PRICE", "There's no live price for this asset yet, so buyers couldn't get a quote. Check its price tickers and wait a minute for the next price refresh.");
      }
    }
    const addressAfter = String(patch.receivingAddress ?? asset.receivingAddress);
    if (patch.enabled === true && addressAfter === PLACEHOLDER_ADDRESS && process.env.DEV_ALLOW_PLACEHOLDER_ADDRESSES !== "true") {
      fail("INVALID_ADDRESS", "Set a real receiving address before enabling this asset.");
    }
    if (Object.keys(patch).length === 0) return;
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (asset as Record<string, unknown>)[k]]));
    await ctx.db.patch(asset._id, { ...patch, updatedAt: Date.now() });
    const filled = addressAfter !== PLACEHOLDER_ADDRESS ? await fillPlaceholderDeals(ctx, key, addressAfter, memoAfter as string | undefined) : 0;
    await audit(ctx, admin, { action: "asset.update", entityType: "asset", entityId: key, before, after: { ...patch, ...(filled ? { dealsGivenAddress: filled } : {}) }, reason });
  },
});


// ───────────────────────── Adding and removing assets ─────────────────────────

const KEY_RE = /^[A-Z0-9]{2,12}(_[A-Z0-9]{2,12})?$/;
const SYMBOL_RE = /^[A-Z0-9]{2,10}$/;
const TICKER_RE = /^[A-Za-z0-9.-]{3,24}$/;

function regexProblem(label: string, re: string): string | null {
  if (!re.startsWith("^") || !re.endsWith("$")) return `${label} must start with ^ and end with $ so it matches the whole value.`;
  if (re.length > 300) return `${label} is too long.`;
  try {
    new RegExp(re);
    return null;
  } catch {
    return `${label} isn't a valid regular expression.`;
  }
}

function urlProblem(label: string, url: string, placeholder: "{hash}" | "{address}"): string | null {
  if (!/^https:\/\/[^\s]+$/.test(url)) return `${label} must be an https:// link.`;
  if (!url.includes(placeholder)) return `${label} must contain ${placeholder}.`;
  return null;
}

const tickersV = v.object({ coinbase: v.optional(v.string()), kraken: v.optional(v.string()), okx: v.optional(v.string()) });

function cleanTickers(t: { coinbase?: string; kraken?: string; okx?: string }) {
  const coinbase = t.coinbase?.trim() || undefined;
  const kraken = t.kraken?.trim() || undefined;
  const okx = t.okx?.trim() || undefined;
  if (!coinbase && !kraken && !okx) fail("INVALID", "Give at least one price ticker (Coinbase, Kraken or OKX).");
  for (const x of [coinbase, kraken, okx]) if (x && !TICKER_RE.test(x)) fail("INVALID", `"${x}" doesn't look like an exchange ticker (e.g. SOL-USD, SOLUSD or SOL-USDT).`);
  return { coinbase, kraken, okx };
}

export const assertAdmin = internalQuery({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return true;
  },
});

/**
 * Looks the price up on the exchanges before an asset is added, so an admin can't add a coin
 * the price feed can't quote. Nothing is saved.
 */
export const checkPrice = action({
  args: { symbol: v.string(), tickers: tickersV },
  handler: async (ctx, a): Promise<{ ok: true; usd: string; source: string } | { ok: false; error: string }> => {
    await ctx.runQuery(internal.adminPlatform.assertAdmin, {});
    const tickers = cleanTickers(a.tickers);
    const p = await fetchUsdPrice(a.symbol.trim().toUpperCase(), tickers);
    return p ? { ok: true, usd: p.usd, source: p.source } : { ok: false, error: "None of Coinbase, Kraken or OKX returned a price for those tickers." };
  },
});

/** New assets start disabled: set the receiving address, wait for a live price, then enable. */
export const createAsset = mutation({
  args: {
    key: v.string(),
    symbol: v.string(),
    name: v.string(),
    network: v.string(),
    decimals: v.number(),
    addressRegex: v.string(),
    txHashRegex: v.string(),
    explorerTxUrl: v.string(),
    explorerAddressUrl: v.string(),
    memoRequired: v.boolean(),
    tickers: tickersV,
    minUsdCents: v.number(),
    maxUsdCents: v.number(),
    reason: v.string(),
  },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const key = a.key.trim().toUpperCase();
    const symbol = a.symbol.trim().toUpperCase();
    const name = a.name.trim();
    const network = a.network.trim();
    if (!KEY_RE.test(key)) fail("INVALID", "The key must be like USDT_TRON: capital letters and digits, one optional underscore.");
    if (!SYMBOL_RE.test(symbol)) fail("INVALID", "The symbol must be 2–10 capital letters or digits.");
    if (name.length < 2 || name.length > 40) fail("INVALID", "The name must be 2–40 characters.");
    if (network.length < 2 || network.length > 40) fail("INVALID", "The network name must be 2–40 characters.");
    if (!Number.isInteger(a.decimals) || a.decimals < 0 || a.decimals > 30) fail("INVALID", "Decimals must be a whole number from 0 to 30.");
    const problem =
      regexProblem("The address format", a.addressRegex.trim()) ??
      regexProblem("The transaction hash format", a.txHashRegex.trim()) ??
      urlProblem("The explorer transaction link", a.explorerTxUrl.trim(), "{hash}") ??
      urlProblem("The explorer address link", a.explorerAddressUrl.trim(), "{address}");
    if (problem) fail("INVALID", problem);
    if (![a.minUsdCents, a.maxUsdCents].every((n) => Number.isInteger(n) && n > 0) || a.minUsdCents < 100 || a.maxUsdCents <= a.minUsdCents) {
      fail("INVALID", "Set a minimum of at least $1 and a maximum above it.");
    }
    const tickers = cleanTickers(a.tickers);
    if (await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", key)).unique()) fail("TAKEN", `An asset with key ${key} already exists.`);

    const all = await ctx.db.query("assets").collect();
    // Assets with the same symbol share one price row (USDT on Tron and on BSC).
    const sameSymbol = all.find((x) => x.symbol === symbol);
    const now = Date.now();
    await ctx.db.insert("assets", {
      key,
      symbol,
      name,
      network,
      decimals: a.decimals,
      coingeckoId: sameSymbol?.coingeckoId ?? `sym:${symbol.toLowerCase()}`,
      priceTickers: tickers,
      enabled: false,
      receivingAddress: PLACEHOLDER_ADDRESS,
      memoRequired: a.memoRequired,
      minUsdCents: a.minUsdCents,
      maxUsdCents: a.maxUsdCents,
      explorerTxUrl: a.explorerTxUrl.trim(),
      explorerAddressUrl: a.explorerAddressUrl.trim(),
      addressRegex: a.addressRegex.trim(),
      txHashRegex: a.txHashRegex.trim(),
      sortOrder: Math.max(-1, ...all.map((x) => x.sortOrder)) + 1,
      updatedAt: now,
    });
    await audit(ctx, admin, { action: "asset.create", entityType: "asset", entityId: key, after: { symbol, network, decimals: a.decimals, tickers }, reason });
    return key;
  },
});

/** Deals and ledger entries that still refer to an asset. */
async function usageOf(ctx: QueryCtx, asset: Doc<"assets">) {
  const deals = await ctx.db.query("transactions").withIndex("by_asset", (q) => q.eq("assetKey", asset.key)).collect();
  const ledger = await ctx.db.query("holdingsLedger").withIndex("by_asset_at", (q) => q.eq("assetKey", asset.key)).first();
  return { deals: deals.length, inProgress: deals.filter((t) => t.status !== "draft" && !TERMINAL.includes(t.status)).length, drafts: deals.filter((t) => t.status === "draft"), ledger: !!ledger };
}

export const removalCheck = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    await requireAdmin(ctx);
    const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", key)).unique();
    if (!asset) return null;
    const u = await usageOf(ctx, asset);
    return { deals: u.deals - u.drafts.length, inProgress: u.inProgress, drafts: u.drafts.length, willArchive: u.deals - u.drafts.length > 0 || u.ledger };
  },
});

/**
 * Removes an asset. Never used → deleted. Used by finished deals or the holdings ledger →
 * archived (hidden, can't be enabled) so receipts, reports and holdings stay correct.
 * Refused while a deal on this asset is still in progress. Drafts using it are deleted, and
 * saved payout wallets for it are removed.
 */
export const removeAsset = mutation({
  args: { key: v.string(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", a.key)).unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const u = await usageOf(ctx, asset);
    if (u.inProgress) {
      fail("IN_USE", `${u.inProgress} deal${u.inProgress === 1 ? " is" : "s are"} still in progress with this asset. Disable it now so no new deals use it, and remove it once they finish.`);
    }
    for (const d of u.drafts) await ctx.db.delete(d._id);
    for (const w of await ctx.db.query("payoutWallets").collect()) {
      if (w.assetKey === asset.key && w.status === "active") await ctx.db.patch(w._id, { status: "removed" });
    }
    const archive = u.deals - u.drafts.length > 0 || u.ledger;
    if (archive) await ctx.db.patch(asset._id, { archivedAt: Date.now(), enabled: false, updatedAt: Date.now() });
    else {
      await ctx.db.delete(asset._id);
      // Drop its price row unless another asset shares it (USDT on two networks).
      const shared = (await ctx.db.query("assets").collect()).some((x) => x.coingeckoId === asset.coingeckoId);
      if (!shared) {
        const price = await ctx.db.query("prices").withIndex("by_coingeckoId", (q) => q.eq("coingeckoId", asset.coingeckoId)).unique();
        if (price) await ctx.db.delete(price._id);
      }
    }
    await audit(ctx, admin, {
      action: archive ? "asset.archive" : "asset.delete",
      entityType: "asset",
      entityId: asset.key,
      before: { symbol: asset.symbol, network: asset.network, enabled: asset.enabled, receivingAddress: asset.receivingAddress },
      reason,
    });
    return { archived: archive };
  },
});

export const restoreAsset = mutation({
  args: { key: v.string(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", a.key)).unique();
    if (!asset?.archivedAt) fail("NOT_FOUND", "No archived asset with that key.");
    await ctx.db.patch(asset._id, { archivedAt: undefined, updatedAt: Date.now() });
    await audit(ctx, admin, { action: "asset.restore", entityType: "asset", entityId: asset.key, reason });
  },
});

/** Change the exchange tickers used for an asset's price. */
export const setPriceTickers = mutation({
  args: { key: v.string(), tickers: tickersV, reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", a.key)).unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const tickers = cleanTickers(a.tickers);
    await ctx.db.patch(asset._id, { priceTickers: tickers, updatedAt: Date.now() });
    await audit(ctx, admin, { action: "asset.price_tickers", entityType: "asset", entityId: asset.key, before: asset.priceTickers, after: tickers, reason });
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
