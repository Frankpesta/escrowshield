import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "./auth";
import { getSetting } from "./settings";
import type { TxStatus } from "./transitions";

/**
 * Account tiers and USD limits (spec §10, plan M6). Tier 1 is granted on KYC approval;
 * tiers 2 and 3 are reached automatically from history; tier 4 is set by an admin with
 * custom limits. A deal is checked against BOTH parties' limits.
 */

export type Limits = { perTx: number; held: number; monthly: number }; // whole USD
export const TIER_NAMES: Record<number, string> = { 0: "Unverified", 1: "New", 2: "Established", 3: "Trusted", 4: "Custom" };

const DAY = 86_400_000;
export const TIER_RULES = {
  2: { completed: 3, ageDays: 14 },
  3: { completed: 15, ageDays: 90, rating: 4.5 },
} as const;

/** Terms locked and money not yet settled: counts toward "held in escrow at once". */
export const COMMITTED: TxStatus[] = ["awaiting_payment", "payment_submitted", "underpaid", "funded", "delivered", "accepted", "disputed", "on_hold"];
/** Locked at some point (counts toward monthly volume if locked in the last 30 days). */
const LOCKED_EVER: TxStatus[] = [...COMMITTED, "completed", "refunded"];

export async function limitsFor(ctx: QueryCtx, user: Pick<Doc<"users">, "tier" | "customLimits">): Promise<Limits | null> {
  if (user.tier <= 0) return null;
  const table = await getSetting(ctx, "tiers.limits");
  if (user.tier >= 4) return user.customLimits ?? table[3]!;
  return table[user.tier] ?? table[1]!;
}

export type Usage = { heldUsdCents: number; monthlyUsdCents: number };

export async function usageFor(ctx: QueryCtx, userId: Id<"users">, now: number, excludeTxId?: Id<"transactions">): Promise<Usage> {
  let held = 0;
  let monthly = 0;
  for (const idx of ["by_buyer_status", "by_seller_status"] as const) {
    for (const status of LOCKED_EVER) {
      const rows = await ctx.db
        .query("transactions")
        .withIndex(idx, (q) => (idx === "by_buyer_status" ? q.eq("buyerId", userId) : q.eq("sellerId", userId)).eq("status", status))
        .collect();
      for (const t of rows) {
        if (t._id === excludeTxId) continue;
        if (COMMITTED.includes(status)) held += t.priceUsdCents;
        if (t.lockedAt && t.lockedAt >= now - 30 * DAY) monthly += t.priceUsdCents;
      }
    }
  }
  return { heldUsdCents: held, monthlyUsdCents: monthly };
}

/** Which limit a new deal of `priceUsdCents` would break, if any. Pure: unit-tested. */
export function limitBreach(limits: Limits, usage: Usage, priceUsdCents: number): keyof Limits | null {
  if (priceUsdCents > limits.perTx * 100) return "perTx";
  if (usage.heldUsdCents + priceUsdCents > limits.held * 100) return "held";
  if (usage.monthlyUsdCents + priceUsdCents > limits.monthly * 100) return "monthly";
  return null;
}

const usd = (dollars: number) => `$${dollars.toLocaleString("en-US")}`;
const WHAT: Record<keyof Limits, string> = { perTx: "per-deal", held: "held-in-escrow", monthly: "30-day volume" };

/** The caller's own per-deal limit (early, friendly check when creating or countering). */
export async function assertWithinPerDeal(ctx: QueryCtx, user: Doc<"users">, priceUsdCents: number) {
  const limits = await limitsFor(ctx, user);
  if (!limits) fail("KYC_REQUIRED", "Complete identity verification to use this feature.");
  if (priceUsdCents > limits.perTx * 100) {
    fail("LIMIT_EXCEEDED", `Your Tier ${user.tier} limit is ${usd(limits.perTx)} per deal. See Account limits for how to raise it.`);
  }
}

/**
 * Full check when terms lock: per deal, held at once and 30-day volume, for both
 * parties. The other party's exact limits aren't revealed.
 */
export async function assertDealWithinLimits(ctx: QueryCtx, tx: Doc<"transactions">, callerId: Id<"users">) {
  const now = Date.now();
  for (const id of [tx.buyerId, tx.sellerId]) {
    if (!id) continue;
    const u = await ctx.db.get(id);
    if (!u) continue;
    const limits = await limitsFor(ctx, u);
    if (!limits) fail("LIMIT_EXCEEDED", "One of the parties isn't verified yet.");
    const breach = limitBreach(limits, await usageFor(ctx, id, now, tx._id), tx.priceUsdCents);
    if (!breach) continue;
    if (id === callerId) {
      fail("LIMIT_EXCEEDED", `This deal would go over your Tier ${u.tier} ${WHAT[breach]} limit of ${usd(limits[breach])}. See Account limits for details.`);
    }
    fail("LIMIT_EXCEEDED", "This deal is above the other party's account limit. They can ask us to review their limits, or you can agree a smaller deal.");
  }
}

/** Next tier the user qualifies for from their history (never lowers; never touches 0 or 4). */
export function eligibleTier(u: Pick<Doc<"users">, "tier" | "completedCount" | "ratingAvg" | "ratingCount" | "disputesLost" | "_creationTime">, now: number): number {
  if (u.tier <= 0 || u.tier >= 4) return u.tier;
  const ageDays = (now - u._creationTime) / DAY;
  const r3 = TIER_RULES[3];
  if (u.completedCount >= r3.completed && ageDays >= r3.ageDays && u.ratingCount > 0 && u.ratingAvg >= r3.rating) return Math.max(u.tier, 3);
  const r2 = TIER_RULES[2];
  if (u.completedCount >= r2.completed && ageDays >= r2.ageDays && !(u.disputesLost ?? 0)) return Math.max(u.tier, 2);
  return u.tier;
}

/** Re-evaluate after a deal settles. Returns the new tier when it went up. */
export async function promoteIfEligible(ctx: MutationCtx, userId: Id<"users"> | undefined): Promise<number | null> {
  if (!userId) return null;
  const u = await ctx.db.get(userId);
  if (!u) return null;
  const next = eligibleTier(u, Date.now());
  if (next <= u.tier) return null;
  await ctx.db.patch(u._id, { tier: next, updatedAt: Date.now() });
  await ctx.db.insert("notifications", {
    userId: u._id,
    type: "tier_up",
    title: `You're now Tier ${next} (${TIER_NAMES[next]})`,
    body: "Your account limits went up thanks to your completed deals. See Account limits for the new numbers.",
    link: "/app/limits",
    at: Date.now(),
  });
  return next;
}
