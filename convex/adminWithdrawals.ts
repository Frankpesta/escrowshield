import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { fail, requireAdmin, type AuthedAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { adjust } from "./lib/balances";
import { explorerAddress, explorerTx, parseAdminAmount, userBrief } from "./lib/adminView";
import { formatUnits, unitsToUsdCents } from "./lib/money";
import { notifyUser } from "./lib/notify";
import { isValidTxHash } from "./lib/txRules";

/**
 * Withdrawal approvals (money model v3). Approving = the admin has sent the crypto from the
 * company wallet and records the tx hash (and the network fee, which comes out of the amount).
 * Rejecting returns the amount to the user's balance. Limits are set per asset.
 */

const statusV = v.union(v.literal("requested"), v.literal("paid"), v.literal("rejected"), v.literal("cancelled"));

function assertNotOwn(admin: AuthedAdmin, w: Doc<"withdrawals">) {
  if (w.userId === admin.user._id || admin.admin.linkedUserIds.includes(w.userId)) {
    fail("OWN_ACCOUNT", "This is your own account's withdrawal, so another admin has to handle it.");
  }
}

async function load(ctx: Parameters<typeof requireAdmin>[0], id: Doc<"withdrawals">["_id"]) {
  const w = await ctx.db.get(id);
  if (!w) fail("NOT_FOUND", "Withdrawal not found.");
  const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", w.assetKey)).unique();
  if (!asset) fail("NOT_FOUND", "Asset not found.");
  return { w, asset };
}

export const list = query({
  args: { status: v.optional(statusV) },
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    const status = a.status ?? "requested";
    const rows = await ctx.db
      .query("withdrawals")
      .withIndex("by_status", (q) => q.eq("status", status))
      .order(status === "requested" ? "asc" : "desc")
      .take(200);
    const assets = new Map<string, Doc<"assets"> | null>();
    const out = [];
    for (const w of rows) {
      if (!assets.has(w.assetKey)) assets.set(w.assetKey, await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", w.assetKey)).unique());
      const asset = assets.get(w.assetKey);
      if (!asset) continue;
      const price = await ctx.db.query("prices").withIndex("by_coingeckoId", (q) => q.eq("coingeckoId", asset.coingeckoId)).unique();
      const user = await ctx.db.get(w.userId);
      const reviewer = w.reviewedBy ? await ctx.db.get(w.reviewedBy) : null;
      const bal = await ctx.db.query("balances").withIndex("by_user_asset", (q) => q.eq("userId", w.userId).eq("assetKey", w.assetKey)).unique();
      out.push({
        id: w._id,
        user: await userBrief(ctx, w.userId),
        userStatus: user?.status ?? null,
        asset: { key: asset.key, symbol: asset.symbol, network: asset.network, decimals: asset.decimals },
        amount: formatUnits(w.amount, asset.decimals),
        usdCents: price ? unitsToUsdCents(w.amount, price.usd, asset.decimals) : null,
        destination: w.destination,
        destinationMemo: w.destinationMemo ?? null,
        destinationUrl: explorerAddress(asset, w.destination),
        flags: w.flags,
        status: w.status,
        requestedAt: w.requestedAt,
        reviewedAt: w.reviewedAt ?? null,
        reviewer: reviewer?.username ?? null,
        txHash: w.txHash ?? null,
        txUrl: explorerTx(asset, w.txHash),
        networkFee: w.networkFee ? formatUnits(w.networkFee, asset.decimals) : null,
        rejectReason: w.rejectReason ?? null,
        requestedAmount: w.requestedAmount ? formatUnits(w.requestedAmount, asset.decimals) : null,
        userAvailable: formatUnits(bal?.available ?? "0", asset.decimals),
        limits: {
          min: asset.withdrawMinUnits ? formatUnits(asset.withdrawMinUnits, asset.decimals) : null,
          max: asset.withdrawMaxUnits ? formatUnits(asset.withdrawMaxUnits, asset.decimals) : null,
        },
      });
    }
    return out;
  },
});

export const counts = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return { requested: (await ctx.db.query("withdrawals").withIndex("by_status", (q) => q.eq("status", "requested")).take(1000)).length };
  },
});

/** The admin sent the crypto: record the hash. The user receives amount − networkFee. */
export const approve = mutation({
  args: { id: v.id("withdrawals"), txHash: v.string(), networkFee: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const { w, asset } = await load(ctx, a.id);
    assertNotOwn(admin, w);
    if (w.status !== "requested") fail("INVALID_STATE", `This withdrawal is already ${w.status}.`);
    const hash = a.txHash.trim();
    if (!isValidTxHash(asset, hash)) fail("INVALID_HASH", `That doesn't look like a ${asset.network} transaction hash.`);
    const used =
      (await ctx.db.query("withdrawals").withIndex("by_txHash", (q) => q.eq("txHash", hash)).first()) ||
      (await ctx.db.query("settlements").withIndex("by_txHash", (q) => q.eq("txHash", hash)).first()) ||
      (await ctx.db.query("transactions").withIndex("by_paymentTxHash", (q) => q.eq("paymentTxHash", hash)).first()) ||
      (await ctx.db.query("holdingsLedger").withIndex("by_refId", (q) => q.eq("refId", hash)).first());
    if (used) fail("HASH_USED", "That transaction hash is already recorded. Each transfer can only be recorded once.");
    const networkFee = a.networkFee?.trim() ? parseAdminAmount(a.networkFee, asset.decimals) : undefined;
    if (networkFee !== undefined && networkFee >= BigInt(w.amount)) fail("INVALID_AMOUNT", "The network fee can't be more than the amount withdrawn.");

    const now = Date.now();
    await ctx.db.patch(w._id, { status: "paid", reviewedBy: admin.user._id, reviewedAt: now, txHash: hash, networkFee: networkFee?.toString() });
    await adjust(ctx, { userId: w.userId, assetKey: w.assetKey, available: 0n, pending: -BigInt(w.amount), kind: "withdrawal_paid", withdrawalId: w._id });
    // The whole amount leaves the company wallet: what the user receives plus the network fee.
    await ctx.db.insert("holdingsLedger", { assetKey: w.assetKey, direction: "out", amount: w.amount, refType: "withdrawal", refId: hash, note: `withdrawal ${w._id}`, at: now });
    await audit(ctx, admin, {
      action: "withdrawal.approve",
      entityType: "withdrawal",
      entityId: w._id,
      before: { status: "requested" },
      after: { status: "paid", txHash: hash, amount: w.amount, networkFee: networkFee?.toString(), destination: w.destination },
    });
    const fmt = (u: string | bigint) => `${formatUnits(u, asset.decimals)} ${asset.symbol}`;
    const received = BigInt(w.amount) - (networkFee ?? 0n);
    await notifyUser(ctx, w.userId, {
      type: "withdrawal_paid",
      title: `Withdrawal sent: ${fmt(received)}`,
      body: `We sent ${fmt(received)} to ${w.destination}${networkFee ? ` (${fmt(w.amount)} minus a ${fmt(networkFee)} network fee)` : ""}. Transaction hash: ${hash}`,
      link: "/app/balance",
    });
  },
});

export const reject = mutation({
  args: { id: v.id("withdrawals"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const { w, asset } = await load(ctx, a.id);
    assertNotOwn(admin, w);
    if (w.status !== "requested") fail("INVALID_STATE", `This withdrawal is already ${w.status}.`);
    const now = Date.now();
    await ctx.db.patch(w._id, { status: "rejected", reviewedBy: admin.user._id, reviewedAt: now, rejectReason: reason });
    await adjust(ctx, { userId: w.userId, assetKey: w.assetKey, available: BigInt(w.amount), pending: -BigInt(w.amount), kind: "withdrawal_rejected", withdrawalId: w._id });
    await audit(ctx, admin, { action: "withdrawal.reject", entityType: "withdrawal", entityId: w._id, before: { status: "requested" }, after: { status: "rejected" }, reason });
    await notifyUser(ctx, w.userId, {
      type: "withdrawal_rejected",
      title: `Withdrawal not sent: ${formatUnits(w.amount, asset.decimals)} ${asset.symbol}`,
      body: `${reason} The amount is back in your balance.`,
      link: "/app/balance",
    });
  },
});

/**
 * Change the amount of a withdrawal that's still waiting for review. Lowering it returns the
 * difference to the user's available balance; raising it takes more from their available
 * balance (refused if there isn't enough). The asset's min/max limits don't apply: it's an
 * admin decision. A reason is optional; if given, it goes to the audit log and to the user.
 */
export const adjustAmount = mutation({
  args: { id: v.id("withdrawals"), amount: v.string(), reason: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = a.reason?.trim() ? a.reason.trim().slice(0, 1000) : undefined;
    const { w, asset } = await load(ctx, a.id);
    assertNotOwn(admin, w);
    if (w.status !== "requested") fail("INVALID_STATE", `This withdrawal is already ${w.status}, so its amount can't change.`);
    const next = parseAdminAmount(a.amount, asset.decimals);
    const prev = BigInt(w.amount);
    if (next === prev) return;
    const diff = next - prev; // > 0: take more from the available balance
    if (diff > 0n) {
      const row = await ctx.db.query("balances").withIndex("by_user_asset", (q) => q.eq("userId", w.userId).eq("assetKey", w.assetKey)).unique();
      const available = BigInt(row?.available ?? "0");
      if (diff > available) {
        fail("INSUFFICIENT_BALANCE", `The user only has ${formatUnits(available, asset.decimals)} ${asset.symbol} more available, so the most this withdrawal can be is ${formatUnits(prev + available, asset.decimals)} ${asset.symbol}.`);
      }
    }
    await ctx.db.patch(w._id, { amount: next.toString(), requestedAmount: w.requestedAmount ?? w.amount });
    await adjust(ctx, { userId: w.userId, assetKey: w.assetKey, available: -diff, pending: diff, kind: "withdrawal_adjusted", withdrawalId: w._id });
    await audit(ctx, admin, { action: "withdrawal.adjust_amount", entityType: "withdrawal", entityId: w._id, before: { amount: w.amount }, after: { amount: next.toString() }, reason });
    const fmt = (u: bigint) => `${formatUnits(u, asset.decimals)} ${asset.symbol}`;
    await notifyUser(ctx, w.userId, {
      type: "withdrawal_requested",
      title: `Withdrawal amount changed to ${fmt(next)}`,
      body: `Our team changed your withdrawal from ${fmt(prev)} to ${fmt(next)}.${reason ? ` ${reason}` : ""}${diff < 0n ? ` The other ${fmt(-diff)} is back in your available balance.` : ""}`,
      link: "/app/balance",
    });
  },
});

/** Minimum and maximum withdrawal per asset, in the asset's own units. Empty = no limit. */
export const setLimits = mutation({
  args: { key: v.string(), min: v.optional(v.string()), max: v.optional(v.string()), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", a.key)).unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const min = a.min?.trim() ? parseAdminAmount(a.min, asset.decimals) : undefined;
    const max = a.max?.trim() ? parseAdminAmount(a.max, asset.decimals) : undefined;
    if (min !== undefined && max !== undefined && max < min) fail("INVALID", "The maximum must be at least the minimum.");
    const before = { min: asset.withdrawMinUnits, max: asset.withdrawMaxUnits };
    await ctx.db.patch(asset._id, { withdrawMinUnits: min?.toString(), withdrawMaxUnits: max?.toString(), updatedAt: Date.now() });
    await audit(ctx, admin, { action: "asset.withdrawal_limits", entityType: "asset", entityId: asset.key, before, after: { min: min?.toString(), max: max?.toString() }, reason });
  },
});
