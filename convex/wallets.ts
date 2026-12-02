import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { fail, requireKyc } from "./lib/auth";
import { checkWalletAddress } from "./lib/risk";
import { isValidAddress } from "./lib/txRules";

/**
 * Saved payout wallets (spec §5.5, plan M6). Usable as soon as they're saved. Deals copy
 * the address when terms lock, so removing a wallet never changes a locked deal.
 */

const MAX_WALLETS = 20;
const LABEL_MAX = 40;

export const list = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireKyc(ctx);
    const rows = await ctx.db
      .query("payoutWallets")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const assets = await ctx.db.query("assets").collect();
    const byKey = new Map(assets.map((a) => [a.key, a]));
    return rows
      .filter((w) => w.status === "active")
      .map((w) => {
        const a = byKey.get(w.assetKey);
        return {
          id: w._id,
          assetKey: w.assetKey,
          symbol: a?.symbol ?? w.assetKey,
          network: a?.network ?? "",
          address: w.address,
          memo: w.memo ?? null,
          label: w.label,
          explorerUrl: a ? a.explorerAddressUrl.replace("{address}", w.address) : null,
        };
      })
      .sort((x, y) => x.symbol.localeCompare(y.symbol) || x.label.localeCompare(y.label));
  },
});

export const add = mutation({
  args: { assetKey: v.string(), address: v.string(), memo: v.optional(v.string()), label: v.string() },
  handler: async (ctx, a) => {
    const { user } = await requireKyc(ctx);
    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", a.assetKey))
      .unique();
    if (!asset || !asset.enabled) fail("INVALID", "Choose a supported asset and network.");
    const address = a.address.trim();
    if (!isValidAddress(asset, address)) fail("INVALID_ADDRESS", `That isn't a valid ${asset.symbol} address on ${asset.network}.`);
    if (address === asset.receivingAddress) fail("INVALID_ADDRESS", "Use your own wallet address, not EscrowShield's.");
    const memo = a.memo?.trim() || undefined;
    if (memo && memo.length > 100) fail("INVALID_ADDRESS", "The memo/tag is too long.");
    if (asset.memoRequired && !memo) fail("INVALID_ADDRESS", `${asset.symbol} on ${asset.network} needs a memo/tag. Without it, funds can be lost.`);
    const label = a.label.trim();
    if (label.length < 1 || label.length > LABEL_MAX) fail("INVALID", `Give the wallet a name of up to ${LABEL_MAX} characters.`);

    const mine = (await ctx.db.query("payoutWallets").withIndex("by_user", (q) => q.eq("userId", user._id)).collect()).filter((w) => w.status === "active");
    if (mine.length >= MAX_WALLETS) fail("LIMIT", `You can save up to ${MAX_WALLETS} wallets. Remove one first.`);
    if (mine.some((w) => w.assetKey === asset.key && w.address.toLowerCase() === address.toLowerCase() && (w.memo ?? "") === (memo ?? ""))) {
      fail("DUPLICATE", "You've already saved this wallet.");
    }
    const id = await ctx.db.insert("payoutWallets", { userId: user._id, assetKey: asset.key, address, memo, label, status: "active" });
    await checkWalletAddress(ctx, user._id, address);
    return id;
  },
});

export const remove = mutation({
  args: { id: v.id("payoutWallets") },
  handler: async (ctx, { id }) => {
    const { user } = await requireKyc(ctx);
    const w = await ctx.db.get(id);
    if (!w || w.userId !== user._id || w.status !== "active") fail("NOT_FOUND", "Wallet not found.");
    await ctx.db.patch(id, { status: "removed" });
  },
});
