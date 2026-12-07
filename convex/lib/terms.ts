import { v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { category } from "../schema";
import { fail } from "./auth";
import { activeTiers, computeFees, type FeeBreakdown } from "./fees";
import { PLACEHOLDER_ADDRESS, validateTermsInput } from "./txRules";
import { assertNotMaintenance, getSetting } from "./settings";

export const feePayerV = v.union(v.literal("buyer"), v.literal("seller"), v.literal("split"));
/** Swap terms: the coin the seller deposits into escrow (`assetKey`, a platform asset) and how much. */
export const swapInputV = v.object({ assetKey: v.optional(v.string()), assetSymbol: v.string(), network: v.string(), amount: v.string() });

/** The negotiable terms. Each version stores a snapshot of exactly these fields. */
export const termsV = v.object({
  title: v.string(),
  category,
  description: v.string(),
  priceUsdCents: v.number(),
  assetKey: v.string(),
  /** Ignored: the fee is always split equally (money model v3). Kept optional for old clients. */
  feePayer: v.optional(feePayerV),
  deliveryWindowDays: v.number(),
  swapDetails: v.optional(swapInputV),
});
export type TermsInput = Infer<typeof termsV>;

export function snapshotOf(tx: Doc<"transactions">): TermsInput {
  return {
    title: tx.title,
    category: tx.category,
    description: tx.description,
    priceUsdCents: tx.priceUsdCents,
    assetKey: tx.assetKey,
    feePayer: tx.feePayer,
    deliveryWindowDays: tx.deliveryWindowDays,
    swapDetails: tx.swapDetails && {
      assetKey: tx.swapDetails.assetKey,
      assetSymbol: tx.swapDetails.assetSymbol,
      network: tx.swapDetails.network,
      amount: tx.swapDetails.amount,
    },
  };
}

/** The fee is always split 50/50 between buyer and seller; nobody chooses who pays. */
export const FEE_PAYER = "split" as const;

export function normalizeTerms(t: TermsInput): TermsInput & { feePayer: typeof FEE_PAYER } {
  return {
    ...t,
    feePayer: FEE_PAYER,
    title: t.title.trim().replace(/\s+/g, " "),
    description: t.description.trim(),
    swapDetails:
      t.category === "crypto_swap" && t.swapDetails
        ? {
            assetKey: t.swapDetails.assetKey?.trim() || undefined,
            assetSymbol: t.swapDetails.assetSymbol.trim().toUpperCase(),
            network: t.swapDetails.network.trim(),
            amount: t.swapDetails.amount.trim(),
          }
        : undefined,
  };
}

/** Assets usable for NEW terms: enabled, with a real receiving address (or the dev override). */
export function assetUsable(asset: Doc<"assets">): boolean {
  if (!asset.enabled) return false;
  if (asset.receivingAddress === PLACEHOLDER_ADDRESS) return process.env.DEV_ALLOW_PLACEHOLDER_ADDRESSES === "true";
  return true;
}

export async function loadAsset(ctx: QueryCtx, key: string): Promise<Doc<"assets">> {
  const asset = await ctx.db
    .query("assets")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (!asset || !assetUsable(asset)) fail("ASSET_UNAVAILABLE", "That crypto isn't available for new deals right now.");
  return asset;
}

/**
 * Full validation of a set of terms, returning the asset and fee breakdown.
 * Used when sending, countering and accepting (drafts are validated loosely).
 */
export async function checkTerms(ctx: QueryCtx, t: TermsInput): Promise<{ asset: Doc<"assets">; fees: FeeBreakdown; swapAsset?: Doc<"assets"> }> {
  const err = validateTermsInput(t);
  if (err) fail("INVALID", err);
  if (!Number.isInteger(t.priceUsdCents) || t.priceUsdCents <= 0) fail("INVALID", "Enter a price in USD.");
  const asset = await loadAsset(ctx, t.assetKey);
  if (t.priceUsdCents < asset.minUsdCents || t.priceUsdCents > asset.maxUsdCents) {
    fail(
      "INVALID",
      `With ${asset.symbol} on ${asset.network}, the price must be between $${(asset.minUsdCents / 100).toLocaleString("en-US")} and $${(asset.maxUsdCents / 100).toLocaleString("en-US")}.`,
    );
  }
  const fees = computeFees(activeTiers(await ctx.db.query("feeTiers").collect()), t.priceUsdCents, t.feePayer ?? FEE_PAYER);
  if (!fees) fail("INVALID", "No fee tier covers this price.");
  const swapAsset = t.category === "crypto_swap" ? await checkSwap(ctx, t, asset) : undefined;
  return { asset, fees, swapAsset };
}

/**
 * Two-sided swaps (money model v3): the swap coin must be a usable platform asset, because the
 * seller deposits it into escrow. Symbol and network must match it; the amount must fit its decimals.
 */
async function checkSwap(ctx: QueryCtx, t: TermsInput, payAsset: Doc<"assets">): Promise<Doc<"assets">> {
  const s = t.swapDetails;
  if (!s?.assetKey) fail("INVALID", "Choose the coin the seller will deposit.");
  const swapAsset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", s.assetKey!)).unique();
  if (!swapAsset || !assetUsable(swapAsset)) fail("ASSET_UNAVAILABLE", "That coin isn't available for swaps right now.");
  if (swapAsset.key === payAsset.key) fail("INVALID", "The buyer's payment and the seller's coin must be different.");
  if (swapAsset.symbol !== s.assetSymbol || swapAsset.network !== s.network) fail("INVALID", "The swap coin details don't match. Choose the coin again.");
  const decimals = s.amount.split(".")[1]?.length ?? 0;
  if (decimals > swapAsset.decimals) fail("INVALID", `${swapAsset.symbol} has at most ${swapAsset.decimals} decimals.`);
  return swapAsset;
}

export async function assertNewDealsOpen(ctx: QueryCtx) {
  await assertNotMaintenance(ctx);
  if (await getSetting(ctx, "kill.pauseNewDeals")) fail("PAUSED", "New deals are paused for maintenance. Please try again later.");
}

/** Human-readable differences between two term snapshots (for the diff view and emails). */
export function diffTerms(a: TermsInput, b: TermsInput): string[] {
  const out: string[] = [];
  const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  if (a.title !== b.title) out.push("title");
  if (a.description !== b.description) out.push("description");
  if (a.category !== b.category) out.push("category");
  if (a.priceUsdCents !== b.priceUsdCents) out.push(`price ${usd(a.priceUsdCents)} → ${usd(b.priceUsdCents)}`);
  if (a.assetKey !== b.assetKey) out.push(`payment asset ${a.assetKey} → ${b.assetKey}`);
  if (a.deliveryWindowDays !== b.deliveryWindowDays) out.push(`delivery window ${a.deliveryWindowDays} → ${b.deliveryWindowDays} days`);
  if (JSON.stringify(a.swapDetails ?? null) !== JSON.stringify(b.swapDetails ?? null)) out.push("swap details");
  return out;
}
