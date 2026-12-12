import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { fail } from "./lib/auth";
import { applyTransition, logEvent } from "./lib/transitions";
import { requireParty } from "./lib/txAccess";
import { alertAdmins, notifyUser } from "./lib/notify";
import { buildQuote, isQuoteLive, QuoteError } from "./lib/quote";
import { formatUnits } from "./lib/money";
import { hashPlaceholder, isValidTxHash, payableAddress, PLACEHOLDER_ADDRESS } from "./lib/txRules";
import { hashRecorded } from "./lib/hashes";
import { assertNotMaintenance } from "./lib/settings";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

/** Refresh when less than this much of the quote is left, so the buyer isn't caught mid-send. */
const MIN_QUOTE_LEFT_MS = 60_000;

/** Everything the payment page needs. Buyers see the receiving address; sellers see progress only. */
export const info = query({
  args: { txId: v.id("transactions") },
  handler: async (ctx, { txId }) => {
    const p = await requireParty(ctx, txId);
    const { tx } = p;
    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", tx.assetKey))
      .unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const buyerPaysUsdCents = tx.priceUsdCents + tx.buyerFeeUsdCents;
    const now = Date.now();
    const pay = tx.receivingAddress ? payableAddress({ address: tx.receivingAddress, memo: tx.receivingMemo }, asset) : null;
    return {
      status: tx.status,
      role: p.role,
      asset: {
        key: asset.key,
        symbol: asset.symbol,
        name: asset.name,
        network: asset.network,
        decimals: asset.decimals,
        memoRequired: asset.memoRequired,
        explorerTxUrl: asset.explorerTxUrl,
        hashPlaceholder: hashPlaceholder(asset),
      },
      buyerPaysUsdCents,
      receivingAddress: p.role === "buyer" ? (pay?.address ?? null) : null,
      receivingMemo: p.role === "buyer" ? (pay?.memo ?? null) : null,
      isTestAddress: pay?.address === PLACEHOLDER_ADDRESS,
      paymentDeadline: tx.paymentDeadline ?? null,
      quote: tx.quote
        ? { ...tx.quote, amountDueDisplay: formatUnits(tx.quote.amountDue, asset.decimals), live: isQuoteLive(tx.quote, now) }
        : null,
      paymentTxHash: tx.paymentTxHash ?? null,
      paymentSubmittedAt: tx.paymentSubmittedAt ?? null,
      amountReceivedDisplay: tx.amountReceived ? formatUnits(tx.amountReceived, asset.decimals) : null,
      shortfallDisplay:
        tx.quote && tx.amountReceived && BigInt(tx.amountReceived) < BigInt(tx.quote.amountDue)
          ? formatUnits(BigInt(tx.quote.amountDue) - BigInt(tx.amountReceived), asset.decimals)
          : null,
      sellerDeposit: await sellerDepositView(ctx, tx, p.role),
    };
  },
});

/** The seller's swap deposit, as each party may see it (only the seller sees the escrow address). */
async function sellerDepositView(ctx: QueryCtx, tx: Doc<"transactions">, role: "buyer" | "seller") {
  const d = tx.sellerDeposit;
  if (!d) return null;
  const a = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", d.assetKey)).unique();
  if (!a) return null;
  const due = BigInt(d.amountDue);
  const received = BigInt(d.received);
  const pay = payableAddress({ address: d.receivingAddress, memo: d.receivingMemo }, a);
  return {
    asset: { key: a.key, symbol: a.symbol, network: a.network, decimals: a.decimals, memoRequired: a.memoRequired, explorerTxUrl: a.explorerTxUrl, hashPlaceholder: hashPlaceholder(a) },
    receivingAddress: role === "seller" ? pay.address : null,
    receivingMemo: role === "seller" ? (pay.memo ?? null) : null,
    isTestAddress: pay.address === PLACEHOLDER_ADDRESS,
    amountDue: formatUnits(due, a.decimals),
    received: formatUnits(received, a.decimals),
    remaining: received < due ? formatUnits(due - received, a.decimals) : "0",
    pendingTxHash: d.pendingTxHash ?? null,
    confirmed: !!d.confirmedAt,
    canSubmit: role === "seller" && tx.status === "funded" && !d.confirmedAt && !d.pendingTxHash && !tx.cancelRequest,
  };
}

/**
 * Two-sided swap: the seller reports their deposit of the swap coin into escrow with its tx hash.
 * Only once the buyer's payment is secured (status funded). An admin then confirms the amount.
 */
export const submitSwapDeposit = mutation({
  args: { txId: v.id("transactions"), txHash: v.string() },
  handler: async (ctx, { txId, txHash }) => {
    const p = await requireParty(ctx, txId);
    await assertNotMaintenance(ctx);
    if (p.role !== "seller") fail("FORBIDDEN", "Only the seller deposits the swap coin.");
    const { tx } = p;
    const d = tx.sellerDeposit;
    if (!d) fail("INVALID_STATE", "This deal has no swap deposit.");
    if (tx.status !== "funded") fail("INVALID_STATE", "Deposit your coins once the buyer's payment is secured.");
    if (tx.cancelRequest) fail("CANCELLED_BY_BUYER", "The buyer cancelled after your delivery window ended, so this deal is being refunded.");
    if (d.confirmedAt) fail("INVALID_STATE", "Your deposit is already confirmed.");
    if (d.pendingTxHash) fail("INVALID_STATE", "We're still checking your last transfer.");
    const asset = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", d.assetKey)).unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const hash = txHash.trim();
    if (!isValidTxHash(asset, hash)) fail("INVALID_HASH", `That doesn't look like a ${asset.network} transaction hash.`);
    if (await hashRecorded(ctx, hash)) fail("HASH_USED", "That transaction hash has already been submitted.");
    const now = Date.now();
    await ctx.db.patch(tx._id, { sellerDeposit: { ...d, pendingTxHash: hash, submittedAt: now }, updatedAt: now });
    await logEvent(ctx, tx._id, "swap_deposit_submitted", { actor: "user", userId: p.user._id }, { txHash: hash });
    await notifyUser(ctx, p.otherId, {
      type: "payment_submitted",
      title: `Seller deposited: ${tx.title}`,
      body: `The seller says they've sent the ${asset.symbol} into escrow. Our team is checking it on the blockchain.`,
      txId,
    });
    await alertAdmins(ctx, {
      kind: "payment_to_confirm",
      title: `Swap deposit to confirm: ${tx.ref}`,
      body: `The seller of "${tx.title}" reported depositing ${formatUnits(BigInt(d.amountDue) - BigInt(d.received), asset.decimals)} ${asset.symbol}. Check it on the explorer.`,
      link: "/admin/payments",
      txId,
    });
  },
});

/**
 * Issue a fresh 15-minute quote when there is none or the current one is about to expire.
 * Called by the payment page on open and on expiry. Stops once the buyer has paid.
 */
export const refreshQuote = mutation({
  args: { txId: v.id("transactions") },
  handler: async (ctx, { txId }) => {
    const p = await requireParty(ctx, txId);
    await assertNotMaintenance(ctx);
    if (p.role !== "buyer") fail("FORBIDDEN", "Only the buyer pays.");
    const { tx } = p;
    if (tx.status !== "awaiting_payment") fail("INVALID_STATE", "This deal isn't awaiting payment.");
    const now = Date.now();
    if (tx.paymentDeadline && now > tx.paymentDeadline) fail("EXPIRED", "The payment window has closed.");
    if (tx.quote && tx.quote.expiresAt - now > MIN_QUOTE_LEFT_MS) return { refreshed: false };

    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", tx.assetKey))
      .unique();
    if (!asset) fail("NOT_FOUND", "Asset not found.");
    const price = await ctx.db
      .query("prices")
      .withIndex("by_coingeckoId", (q) => q.eq("coingeckoId", asset.coingeckoId))
      .unique();
    try {
      const quote = buildQuote({ usdCents: tx.priceUsdCents + tx.buyerFeeUsdCents, decimals: asset.decimals, price, now });
      await ctx.db.patch(tx._id, { quote, updatedAt: now });
      await logEvent(ctx, tx._id, "quote", { actor: "system" }, { amountDue: quote.amountDue, usdPerUnit: quote.usdPerUnit });
      return { refreshed: true };
    } catch (e) {
      if (e instanceof QuoteError) fail(e.code, e.message);
      throw e;
    }
  },
});

/** "I've paid": records the tx hash and freezes the quote. An admin then verifies on the explorer (M5). */
export const submit = mutation({
  args: { txId: v.id("transactions"), txHash: v.string() },
  handler: async (ctx, { txId, txHash }) => {
    const p = await requireParty(ctx, txId);
    await assertNotMaintenance(ctx);
    if (p.role !== "buyer") fail("FORBIDDEN", "Only the buyer pays.");
    const { tx } = p;
    const hash = await checkPaymentHash(ctx, tx, txHash);
    if (!tx.quote) fail("NO_QUOTE", "Open the payment page to get the amount to pay first.");

    await applyTransition(ctx, tx, "submit_payment", { actor: "buyer", userId: p.user._id }, {
      patch: { paymentTxHash: hash, paymentSubmittedAt: Date.now() },
      data: { txHash: hash, amountDue: tx.quote.amountDue, quoteExpired: !isQuoteLive(tx.quote, Date.now()) },
    });
    await notifyUser(ctx, p.otherId, {
      type: "payment_submitted",
      title: `Buyer reports payment: ${tx.title}`,
      body: "The buyer says they've paid. Our team is verifying it on the blockchain. Don't deliver until we confirm the payment is secured.",
      txId,
    });
    await alertAdmins(ctx, {
      kind: "payment_to_confirm",
      title: `Payment to confirm: ${tx.ref}`,
      body: `The buyer of "${tx.title}" submitted a payment hash. Check it on the explorer and confirm the amount received.`,
      link: "/admin/payments",
      txId,
    });
  },
});

/**
 * A payment hash must match the asset's network format and must never have been used
 * before: not as any deal's latest payment, and not as an earlier top-up (ledger).
 */
async function checkPaymentHash(ctx: QueryCtx, tx: Doc<"transactions">, txHash: string): Promise<string> {
  const asset = await ctx.db
    .query("assets")
    .withIndex("by_key", (q) => q.eq("key", tx.assetKey))
    .unique();
  if (!asset) fail("NOT_FOUND", "Asset not found.");
  const hash = txHash.trim();
  if (!isValidTxHash(asset, hash)) fail("INVALID_HASH", `That doesn't look like a ${asset.network} transaction hash.`);
  if (await hashRecorded(ctx, hash)) fail("HASH_USED", "That transaction hash has already been submitted for a payment.");
  return hash;
}

/**
 * Underpaid deal: the buyer sends the difference to the same address and submits the
 * new hash. The quote stays frozen; an admin verifies the top-up like the first payment.
 */
export const submitTopup = mutation({
  args: { txId: v.id("transactions"), txHash: v.string() },
  handler: async (ctx, { txId, txHash }) => {
    const p = await requireParty(ctx, txId);
    await assertNotMaintenance(ctx);
    if (p.role !== "buyer") fail("FORBIDDEN", "Only the buyer pays.");
    const { tx } = p;
    if (tx.status !== "underpaid") fail("INVALID_STATE", "This deal doesn't need a top-up.");
    const hash = await checkPaymentHash(ctx, tx, txHash);
    await applyTransition(ctx, tx, "submit_topup", { actor: "buyer", userId: p.user._id }, {
      patch: { paymentTxHash: hash, paymentSubmittedAt: Date.now() },
      data: { txHash: hash, topup: true },
    });
    await notifyUser(ctx, p.otherId, {
      type: "payment_submitted",
      title: `Buyer topped up: ${tx.title}`,
      body: "The buyer sent the rest of the payment. Our team is verifying it. Don't deliver until we confirm the payment is secured.",
      txId,
    });
  },
});

