import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { fail, requireKyc, requireUser } from "./lib/auth";
import { hashToken } from "./lib/crypto";
import { logEvent } from "./lib/transitions";
import { notifyUser } from "./lib/notify";

async function findByToken(ctx: Parameters<typeof requireUser>[0], token: string) {
  if (!/^[a-z2-7]{40,64}$/.test(token)) return null;
  return await ctx.db
    .query("transactions")
    .withIndex("by_inviteTokenHash", (q) => q.eq("inviteTokenHash", hashToken(token)))
    .unique();
}

/**
 * What an invite link points to. Needs a signed-in account (any KYC state), so a new
 * user can see what they were invited to before verifying.
 */
export const preview = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const { user } = await requireUser(ctx);
    const tx = await findByToken(ctx, token);
    if (!tx || !["pending_acceptance", "negotiating"].includes(tx.status)) return { state: "invalid" as const };
    if (tx.inviteExpiresAt && tx.inviteExpiresAt < Date.now()) return { state: "invalid" as const };
    if (tx.creatorId === user._id) return { state: "own" as const, txId: tx._id };
    const otherSlot = tx.creatorRole === "buyer" ? tx.sellerId : tx.buyerId;
    if (otherSlot === user._id) return { state: "joined" as const, txId: tx._id };
    if (otherSlot) return { state: "taken" as const };
    const creator = await ctx.db.get(tx.creatorId);
    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", tx.assetKey))
      .unique();
    return {
      state: "open" as const,
      emailMismatch: !!tx.inviteEmail && tx.inviteEmail !== user.email,
      kycApproved: user.kycStatus === "approved",
      deal: {
        ref: tx.ref,
        title: tx.title,
        category: tx.category,
        description: tx.description,
        priceUsdCents: tx.priceUsdCents,
        asset: asset ? `${asset.symbol} · ${asset.network}` : tx.assetKey,
        yourRole: tx.creatorRole === "buyer" ? ("seller" as const) : ("buyer" as const),
        feePayer: tx.feePayer,
        deliveryWindowDays: tx.deliveryWindowDays,
        expiresAt: tx.inviteExpiresAt ?? null,
        from: creator && { username: creator.username, memberSince: creator._creationTime, completedCount: creator.completedCount, ratingAvg: creator.ratingAvg, ratingCount: creator.ratingCount },
      },
    };
  },
});

/** Join the deal as the counterparty. Email invites can only be claimed by that email. */
export const claim = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const { user } = await requireKyc(ctx);
    const tx = await findByToken(ctx, token);
    if (!tx || !["pending_acceptance", "negotiating"].includes(tx.status) || (tx.inviteExpiresAt ?? 0) < Date.now()) {
      fail("INVALID_INVITE", "This invite link is invalid or has expired.");
    }
    if (tx.creatorId === user._id) fail("INVALID_INVITE", "You created this deal.");
    if (tx.inviteEmail && tx.inviteEmail !== user.email) {
      fail("EMAIL_MISMATCH", "This invite was sent to a different email address. Sign in with that account to open it.");
    }
    const slot = tx.creatorRole === "buyer" ? "sellerId" : "buyerId";
    if (tx[slot] && tx[slot] !== user._id) fail("INVALID_INVITE", "Someone else has already joined this deal.");
    await ctx.db.patch(tx._id, { [slot]: user._id, inviteTokenHash: undefined, updatedAt: Date.now() });
    await logEvent(ctx, tx._id, "joined", { actor: "user", userId: user._id });
    await notifyUser(ctx, tx.creatorId, {
      type: "deal_joined",
      title: `@${user.username} joined your deal`,
      body: `@${user.username} opened your invite for "${tx.title}" and is reviewing the terms.`,
      txId: tx._id,
      email: false,
    });
    return { txId: tx._id };
  },
});
