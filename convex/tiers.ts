import { query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { limitsFor, TIER_NAMES, TIER_RULES, usageFor } from "./lib/tiers";

/** The caller's tier, limits, current usage and what the next tier needs (Account limits page). */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    const now = Date.now();
    const limits = await limitsFor(ctx, user);
    const usage = limits ? await usageFor(ctx, user._id, now) : { heldUsdCents: 0, monthlyUsdCents: 0 };
    const ageDays = Math.floor((now - user._creationTime) / 86_400_000);
    const next =
      user.tier === 1
        ? { tier: 2, name: TIER_NAMES[2], needs: [
            { label: `${TIER_RULES[2].completed} completed deals`, done: user.completedCount >= TIER_RULES[2].completed, progress: `${Math.min(user.completedCount, TIER_RULES[2].completed)}/${TIER_RULES[2].completed}` },
            { label: `Account ${TIER_RULES[2].ageDays}+ days old`, done: ageDays >= TIER_RULES[2].ageDays, progress: `${Math.min(ageDays, TIER_RULES[2].ageDays)}/${TIER_RULES[2].ageDays} days` },
            { label: "No disputes decided against you", done: !(user.disputesLost ?? 0), progress: null },
          ] }
        : user.tier === 2
          ? { tier: 3, name: TIER_NAMES[3], needs: [
              { label: `${TIER_RULES[3].completed} completed deals`, done: user.completedCount >= TIER_RULES[3].completed, progress: `${Math.min(user.completedCount, TIER_RULES[3].completed)}/${TIER_RULES[3].completed}` },
              { label: `Account ${TIER_RULES[3].ageDays}+ days old`, done: ageDays >= TIER_RULES[3].ageDays, progress: `${Math.min(ageDays, TIER_RULES[3].ageDays)}/${TIER_RULES[3].ageDays} days` },
              { label: `Rating of ${TIER_RULES[3].rating} or more`, done: user.ratingCount > 0 && user.ratingAvg >= TIER_RULES[3].rating, progress: user.ratingCount ? user.ratingAvg.toFixed(1) : "no ratings yet" },
            ] }
          : null;
    return { tier: user.tier, name: TIER_NAMES[user.tier] ?? "Custom", kycStatus: user.kycStatus, limits, usage, next };
  },
});
