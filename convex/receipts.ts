import { v } from "convex/values";
import { query } from "./_generated/server";
import { fail } from "./lib/auth";
import { formatUnits } from "./lib/money";
import { requireParty } from "./lib/txAccess";
import { CATEGORY_LABELS } from "./lib/txRules";

/**
 * Receipt for a finished deal (spec §5.10), for either party. Shows only what that party may
 * see: the deal terms, fees, what was received, and the settlements, with addresses shown
 * only for the viewer's own payout or refund.
 */
export const forTx = query({
  args: { txId: v.id("transactions") },
  handler: async (ctx, { txId }) => {
    const p = await requireParty(ctx, txId);
    const { tx } = p;
    // Not finished yet: no receipt (the page explains). Non-parties already got NOT_FOUND.
    if (tx.status !== "completed" && tx.status !== "refunded") return null;
    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", tx.assetKey))
      .unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const [buyer, seller] = await Promise.all([tx.buyerId && ctx.db.get(tx.buyerId), tx.sellerId && ctx.db.get(tx.sellerId)]);
    const events = await ctx.db
      .query("txEvents")
      .withIndex("by_tx_at", (q) => q.eq("txId", tx._id))
      .collect();
    const at = (type: string) => events.find((e) => e.type === type)?.at ?? null;
    const lastAt = (types: string[]) => events.filter((e) => types.includes(e.type)).at(-1)?.at ?? null;

    const settlements = (
      await ctx.db
        .query("settlements")
        .withIndex("by_tx_kind", (q) => q.eq("txId", tx._id))
        .collect()
    )
      .filter((s) => s.status === "paid")
      .map((s) => {
        const toSeller = s.kind === "release" || s.kind === "split_release";
        const mine = (toSeller && p.role === "seller") || (!toSeller && p.role === "buyer");
        return {
          kind: s.kind,
          to: toSeller ? ("seller" as const) : ("buyer" as const),
          amount: formatUnits(s.amount, asset.decimals),
          txHash: s.txHash ?? null,
          txUrl: s.txHash ? asset.explorerTxUrl.replace("{hash}", s.txHash) : null,
          destination: mine ? s.destination : null,
          paidAt: s.paidAt ?? null,
        };
      });

    return {
      ref: tx.ref,
      title: tx.title,
      category: CATEGORY_LABELS[tx.category],
      status: tx.status,
      resolution: tx.resolution ?? (tx.status === "completed" ? "release" : "refund"),
      viewerRole: p.role,
      buyer: buyer ? buyer.username : null,
      seller: seller ? seller.username : null,
      priceUsdCents: tx.priceUsdCents,
      feeUsdCents: tx.feeUsdCents,
      buyerFeeUsdCents: tx.buyerFeeUsdCents,
      sellerFeeUsdCents: tx.sellerFeeUsdCents,
      feePayer: tx.feePayer,
      asset: { symbol: asset.symbol, network: asset.network },
      usdPerUnit: tx.quote?.usdPerUnit ?? null,
      amountReceived: tx.amountReceived ? formatUnits(tx.amountReceived, asset.decimals) : null,
      paymentTxHash: tx.paymentTxHash ?? null,
      paymentTxUrl: tx.paymentTxHash ? asset.explorerTxUrl.replace("{hash}", tx.paymentTxHash) : null,
      settlements,
      dates: {
        created: tx._creationTime,
        agreed: tx.lockedAt ?? null,
        funded: at("payment_confirmed"),
        delivered: lastAt(["deliver"]),
        closed: lastAt(["mark_released", "mark_refunded"]) ?? tx.updatedAt,
      },
      issuedAt: Date.now(),
    };
  },
});
