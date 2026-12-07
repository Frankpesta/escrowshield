import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { fail, requireKyc } from "./lib/auth";
import { adjust } from "./lib/balances";
import { formatUnits, unitsToUsdCents } from "./lib/money";
import { alertAdmins, notifyUser } from "./lib/notify";
import { parseAdminAmount } from "./lib/adminView";
import { rateLimit } from "./lib/rateLimit";
import { onWatchlist } from "./lib/risk";
import { assertNotMaintenance } from "./lib/settings";

/**
 * In-app balances and withdrawals for users (money model v3). Completed deals and refunds
 * credit the balance; users withdraw to one of their saved payout wallets, and an admin
 * approves (sends the crypto) or rejects each request.
 */

function limitsView(asset: Doc<"assets">) {
  return {
    min: asset.withdrawMinUnits ? formatUnits(asset.withdrawMinUnits, asset.decimals) : null,
    max: asset.withdrawMaxUnits ? formatUnits(asset.withdrawMaxUnits, asset.decimals) : null,
  };
}

/** The user's balances per asset, with live USD values and the wallets they can withdraw to. */
export const balances = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireKyc(ctx);
    const rows = await ctx.db.query("balances").withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
    const wallets = (await ctx.db.query("payoutWallets").withIndex("by_user", (q) => q.eq("userId", user._id)).collect()).filter((w) => w.status === "active");
    const out = [];
    for (const b of rows) {
      if (BigInt(b.available) === 0n && BigInt(b.pending) === 0n) continue;
      const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", b.assetKey)).unique();
      if (!asset) continue;
      const price = await ctx.db.query("prices").withIndex("by_coingeckoId", (q) => q.eq("coingeckoId", asset.coingeckoId)).unique();
      out.push({
        assetKey: asset.key,
        symbol: asset.symbol,
        name: asset.name,
        network: asset.network,
        decimals: asset.decimals,
        memoRequired: asset.memoRequired,
        available: formatUnits(b.available, asset.decimals),
        pending: formatUnits(b.pending, asset.decimals),
        // Live USD values: they move with the market (money model v3, feature 3).
        usdPerUnit: price?.usd ?? null,
        availableUsdCents: price ? unitsToUsdCents(b.available, price.usd, asset.decimals) : null,
        pendingUsdCents: price ? unitsToUsdCents(b.pending, price.usd, asset.decimals) : null,
        priceUpdatedAt: price?.updatedAt ?? null,
        limits: limitsView(asset),
        wallets: wallets.filter((w) => w.assetKey === asset.key).map((w) => ({ id: w._id, label: w.label, address: w.address, memo: w.memo ?? null })),
      });
    }
    return out.sort((a, b) => (b.availableUsdCents ?? 0) - (a.availableUsdCents ?? 0));
  },
});

/** Recent withdrawals and balance credits, newest first. */
export const history = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireKyc(ctx);
    const assets = new Map<string, Doc<"assets"> | null>();
    const asset = async (key: string) => {
      if (!assets.has(key)) assets.set(key, await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", key)).unique());
      return assets.get(key)!;
    };
    const withdrawals = await ctx.db.query("withdrawals").withIndex("by_user", (q) => q.eq("userId", user._id)).order("desc").take(50);
    const entries = (await ctx.db.query("balanceEntries").withIndex("by_user_at", (q) => q.eq("userId", user._id)).order("desc").take(100)).filter(
      (e) => ["deal_payout", "deal_refund", "overpay_refund", "swap_received", "swap_returned"].includes(e.kind),
    );
    const w = [];
    for (const x of withdrawals) {
      const a = await asset(x.assetKey);
      if (!a) continue;
      w.push({
        id: x._id,
        symbol: a.symbol,
        network: a.network,
        amount: formatUnits(x.amount, a.decimals),
        received: x.networkFee ? formatUnits(BigInt(x.amount) - BigInt(x.networkFee), a.decimals) : null,
        networkFee: x.networkFee ? formatUnits(x.networkFee, a.decimals) : null,
        destination: x.destination,
        status: x.status,
        txHash: x.txHash ?? null,
        txUrl: x.txHash ? a.explorerTxUrl.replace("{hash}", x.txHash) : null,
        rejectReason: x.rejectReason ?? null,
        requestedAt: x.requestedAt,
        reviewedAt: x.reviewedAt ?? null,
      });
    }
    const credits = [];
    for (const e of entries) {
      const a = await asset(e.assetKey);
      const tx = e.txId ? await ctx.db.get(e.txId) : null;
      if (!a) continue;
      credits.push({ id: e._id, kind: e.kind, symbol: a.symbol, amount: formatUnits(e.amount, a.decimals), tx: tx ? { id: tx._id, ref: tx.ref, title: tx.title } : null, at: e.at });
    }
    return { withdrawals: w, credits };
  },
});

export const request = mutation({
  args: { assetKey: v.string(), amount: v.string(), walletId: v.id("payoutWallets") },
  handler: async (ctx, a) => {
    const { user } = await requireKyc(ctx);
    await assertNotMaintenance(ctx);
    const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", a.assetKey)).unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const wallet = await ctx.db.get(a.walletId);
    if (!wallet || wallet.userId !== user._id || wallet.status !== "active") fail("INVALID", "Choose one of your saved wallets.");
    if (wallet.assetKey !== asset.key) fail("INVALID", `That wallet isn't for ${asset.symbol} on ${asset.network}.`);
    if (asset.memoRequired && !wallet.memo) fail("INVALID", `${asset.symbol} on ${asset.network} needs a memo/tag. Edit the wallet to add one.`);

    const amount = parseAdminAmount(a.amount, asset.decimals);
    const fmt = (u: string | bigint) => `${formatUnits(u, asset.decimals)} ${asset.symbol}`;
    if (asset.withdrawMinUnits && amount < BigInt(asset.withdrawMinUnits)) fail("BELOW_MIN", `The minimum withdrawal is ${fmt(asset.withdrawMinUnits)}.`);
    if (asset.withdrawMaxUnits && amount > BigInt(asset.withdrawMaxUnits)) fail("ABOVE_MAX", `The maximum withdrawal is ${fmt(asset.withdrawMaxUnits)}.`);
    const row = await ctx.db.query("balances").withIndex("by_user_asset", (q) => q.eq("userId", user._id).eq("assetKey", asset.key)).unique();
    const available = BigInt(row?.available ?? "0");
    if (amount > available) fail("INSUFFICIENT_BALANCE", `You have ${fmt(available)} available.`);
    await rateLimit(ctx, "withdrawal", user._id);

    const flags = (await onWatchlist(ctx, wallet.address)) ? ["watchlist_address"] : [];
    const now = Date.now();
    const id = await ctx.db.insert("withdrawals", {
      userId: user._id,
      assetKey: asset.key,
      amount: amount.toString(),
      walletId: wallet._id,
      destination: wallet.address,
      destinationMemo: wallet.memo,
      status: "requested",
      flags,
      requestedAt: now,
    });
    await adjust(ctx, { userId: user._id, assetKey: asset.key, available: -amount, pending: amount, kind: "withdrawal_requested", withdrawalId: id });
    await ctx.db.insert("auditLog", {
      actorType: "user",
      actorId: user._id,
      action: "withdrawal.request",
      entityType: "withdrawal",
      entityId: id,
      after: { assetKey: asset.key, amount: amount.toString(), destination: wallet.address, flags },
      at: now,
    });
    await notifyUser(ctx, user._id, {
      type: "withdrawal_requested",
      title: `Withdrawal requested: ${fmt(amount)}`,
      body: `To "${wallet.label}". Our team reviews every withdrawal; you'll get the transaction hash when it's sent.`,
      link: "/app/balance",
      email: false,
    });
    await alertAdmins(ctx, {
      kind: "withdrawal_requested",
      title: `Withdrawal to approve: ${fmt(amount)}`,
      body: `@${user.username} asked to withdraw ${fmt(amount)} on ${asset.network}.${flags.length ? " The destination is on the watchlist." : ""}`,
      link: "/admin/withdrawals",
    });
    return id;
  },
});

/** Cancel your own request while it's still waiting for review. The amount returns to your balance. */
export const cancel = mutation({
  args: { id: v.id("withdrawals") },
  handler: async (ctx, { id }) => {
    const { user } = await requireKyc(ctx);
    const w = await ctx.db.get(id);
    if (!w || w.userId !== user._id) fail("NOT_FOUND", "Withdrawal not found.");
    if (w.status !== "requested") fail("INVALID_STATE", "Only a withdrawal waiting for review can be cancelled.");
    await ctx.db.patch(w._id, { status: "cancelled", reviewedAt: Date.now() });
    await adjust(ctx, { userId: user._id, assetKey: w.assetKey, available: BigInt(w.amount), pending: -BigInt(w.amount), kind: "withdrawal_cancelled", withdrawalId: w._id });
    await ctx.db.insert("auditLog", { actorType: "user", actorId: user._id, action: "withdrawal.cancel", entityType: "withdrawal", entityId: w._id, at: Date.now() });
  },
});
