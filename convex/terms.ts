import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { fail } from "./lib/auth";
import { applyTransition } from "./lib/transitions";
import { requireParty, type PartyCtx } from "./lib/txAccess";
import { notifyUser } from "./lib/notify";
import { assertNewDealsOpen, checkTerms, diffTerms, normalizeTerms, snapshotOf, termsV } from "./lib/terms";
import { getSetting } from "./lib/settings";
import { TX_LIMITS } from "./lib/txRules";
import { addressPatch } from "./transactions";
import { assertDealWithinLimits, assertWithinPerDeal } from "./lib/tiers";
import { checksAtLock } from "./lib/risk";
import type { MutationCtx } from "./_generated/server";
import { rateLimit } from "./lib/rateLimit";

const addressArgs = {
  myAddress: v.optional(v.string()),
  myMemo: v.optional(v.string()),
  /** Crypto swap only: where the buyer receives the seller's coin. */
  swapReceivingAddress: v.optional(v.string()),
};

async function latestVersion(ctx: MutationCtx, p: PartyCtx) {
  const latest = await ctx.db
    .query("termsVersions")
    .withIndex("by_tx_version", (q) => q.eq("txId", p.tx._id).eq("version", p.tx.currentTermsVersion))
    .unique();
  if (!latest) fail("INVALID_STATE", "These terms can't be changed.");
  return latest;
}

function assertMyTurn(p: PartyCtx, proposedBy: string) {
  if (!p.otherId) fail("INVALID_STATE", "The other party hasn't joined yet.");
  if (proposedBy === p.user._id) fail("NOT_YOUR_TURN", "You proposed these terms. Waiting for the other party.");
}

function swapPatch(p: PartyCtx, swap: { assetSymbol: string; network: string; amount: string } | undefined, recv?: string) {
  if (!swap) return { swapDetails: undefined };
  const current = p.tx.swapDetails?.buyerReceivingAddress;
  const next = p.role === "buyer" && recv !== undefined ? recv.trim().slice(0, 200) : current;
  return { swapDetails: { ...swap, buyerReceivingAddress: next } };
}

/** Propose changed terms (a counter-offer). The other party then accepts, counters or declines. */
export const counter = mutation({
  args: { txId: v.id("transactions"), terms: termsV, message: v.optional(v.string()), ...addressArgs },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    await rateLimit(ctx, "terms", p.user._id);
    const latest = await latestVersion(ctx, p);
    assertMyTurn(p, latest.proposedBy);
    const terms = normalizeTerms(a.terms);
    if (diffTerms(latest.snapshot, terms).length === 0) fail("INVALID", "Change at least one term, or accept the current ones.");
    const { asset, fees } = await checkTerms(ctx, terms);
    await assertWithinPerDeal(ctx, p.user, terms.priceUsdCents);
    const message = a.message?.trim().slice(0, TX_LIMITS.message.max) || undefined;

    // Re-check the proposer's own address against the (possibly new) asset.
    const myAddr = a.myAddress ?? (p.role === "seller" ? p.tx.sellerPayoutAddress : p.tx.buyerRefundAddress);
    const myMemo = a.myMemo ?? (p.role === "seller" ? p.tx.sellerPayoutMemo : p.tx.buyerRefundMemo);
    // Required so the other side can accept this counter straight away.
    if (!myAddr) fail("INVALID_ADDRESS", p.role === "seller" ? "Enter the wallet you'll be paid to." : "Enter the wallet for refunds.");
    const addr = addressPatch(p.role, asset, myAddr, myMemo);

    const now = Date.now();
    await ctx.db.patch(latest._id, { status: "superseded" });
    const version = p.tx.currentTermsVersion + 1;
    await ctx.db.insert("termsVersions", { txId: p.tx._id, version, proposedBy: p.user._id, snapshot: terms, message, status: "proposed", at: now });
    const days = await getSetting(ctx, "timers.inviteDays");
    await applyTransition(ctx, p.tx, "counter", { actor: p.role, userId: p.user._id }, {
      patch: {
        ...terms,
        ...swapPatch(p, terms.swapDetails, a.swapReceivingAddress),
        ...addr,
        feeUsdCents: fees.feeUsdCents,
        buyerFeeUsdCents: fees.buyerFeeUsdCents,
        sellerFeeUsdCents: fees.sellerFeeUsdCents,
        currentTermsVersion: version,
        // The other side gets a fresh response window for each counter-offer.
        inviteExpiresAt: now + days * 86_400_000,
      },
      data: { version, changes: diffTerms(latest.snapshot, terms) },
    });
    await notifyUser(ctx, p.otherId, {
      type: "counter_offer",
      title: `Counter-offer on "${terms.title}"`,
      body: `@${p.user.username} proposed new terms (${diffTerms(latest.snapshot, terms).join(", ")}).${message ? ` Message: "${message}"` : ""}`,
      txId: p.tx._id,
    });
    return { version };
  },
});

/**
 * Accept the current terms. Locks terms, fees and both addresses, and opens the payment
 * window. `version` guards against accepting terms that changed while the page was open.
 */
export const accept = mutation({
  args: { txId: v.id("transactions"), version: v.number(), ...addressArgs },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    await assertNewDealsOpen(ctx);
    const latest = await latestVersion(ctx, p);
    assertMyTurn(p, latest.proposedBy);
    if (latest.version !== a.version) fail("TERMS_CHANGED", "The terms changed while you were reviewing. Please check the latest version.");
    const terms = snapshotOf(p.tx);
    const { asset } = await checkTerms(ctx, terms);

    const myAddr = a.myAddress ?? (p.role === "seller" ? p.tx.sellerPayoutAddress : p.tx.buyerRefundAddress);
    const myMemo = a.myMemo ?? (p.role === "seller" ? p.tx.sellerPayoutMemo : p.tx.buyerRefundMemo);
    if (!myAddr) fail("INVALID_ADDRESS", p.role === "seller" ? "Enter the wallet you'll be paid to." : "Enter the wallet for refunds.");
    const mine = addressPatch(p.role, asset, myAddr, myMemo);

    // The other party's address must be valid for the agreed asset too.
    const otherRole = p.role === "seller" ? "buyer" : "seller";
    const otherAddr = otherRole === "seller" ? p.tx.sellerPayoutAddress : p.tx.buyerRefundAddress;
    const otherMemo = otherRole === "seller" ? p.tx.sellerPayoutMemo : p.tx.buyerRefundMemo;
    if (!otherAddr) fail("OTHER_ADDRESS_MISSING", "The other party still needs to add their wallet. Ask them to counter with their address.");
    try {
      addressPatch(otherRole, asset, otherAddr, otherMemo);
    } catch {
      fail("OTHER_ADDRESS_INVALID", `The other party's wallet isn't valid for ${asset.symbol} on ${asset.network}. Ask them to update it.`);
    }

    const swap = swapPatch(p, terms.swapDetails, a.swapReceivingAddress);
    if (terms.category === "crypto_swap" && !(swap.swapDetails?.buyerReceivingAddress && swap.swapDetails.buyerReceivingAddress.length >= 10)) {
      fail("INVALID_ADDRESS", p.role === "buyer" ? "Enter the wallet where you'll receive the seller's crypto." : "The buyer still needs to add their receiving wallet.");
    }

    await assertDealWithinLimits(ctx, p.tx, p.user._id);

    const now = Date.now();
    const hours = await getSetting(ctx, "timers.paymentWindowHours");
    await ctx.db.patch(latest._id, { status: "accepted" });
    const locked = await applyTransition(ctx, p.tx, "accept_terms", { actor: p.role, userId: p.user._id }, {
      patch: {
        lockedAt: now,
        ...mine,
        ...swap,
        receivingAddress: asset.receivingAddress,
        receivingMemo: asset.receivingMemo,
        paymentDeadline: now + hours * 3_600_000,
        inviteTokenHash: undefined,
        inviteExpiresAt: undefined,
      },
      data: { version: latest.version },
    });
    await checksAtLock(ctx, locked);
    const buyerId = p.role === "buyer" ? p.user._id : p.otherId;
    const sellerId = p.role === "seller" ? p.user._id : p.otherId;
    await notifyUser(ctx, buyerId, {
      type: "terms_accepted",
      title: `Terms agreed: ${terms.title}`,
      body: `The deal is locked. Pay within ${hours} hours from the payment page; the crypto amount is quoted live.`,
      txId: p.tx._id,
    });
    await notifyUser(ctx, sellerId, {
      type: "terms_accepted",
      title: `Terms agreed: ${terms.title}`,
      body: "The deal is locked. We'll tell you as soon as the buyer's payment is confirmed. Don't deliver before then.",
      txId: p.tx._id,
    });
  },
});

export const decline = mutation({
  args: { txId: v.id("transactions"), reason: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    const latest = await latestVersion(ctx, p);
    assertMyTurn(p, latest.proposedBy);
    const reason = a.reason?.trim().slice(0, 500) || undefined;
    await ctx.db.patch(latest._id, { status: "declined" });
    await applyTransition(ctx, p.tx, "decline", { actor: p.role, userId: p.user._id }, { patch: { inviteTokenHash: undefined }, data: { reason } });
    await notifyUser(ctx, p.otherId, {
      type: "terms_declined",
      title: `Deal declined: ${p.tx.title}`,
      body: `@${p.user.username} declined the deal.${reason ? ` Reason: ${reason}` : ""}`,
      txId: p.tx._id,
    });
  },
});
