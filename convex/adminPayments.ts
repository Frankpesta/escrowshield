import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { assertNotOwnDeal, explorerAddress, explorerTx, loadAsset, loadTx, parseAdminAmount, userBrief } from "./lib/adminView";
import { formatUnits } from "./lib/money";
import { notifyUser } from "./lib/notify";
import { getSetting } from "./lib/settings";
import { overpayment } from "./lib/settlement";
import { applyTransition } from "./lib/transitions";
import { holdIfHighRisk, raiseRisk } from "./lib/risk";

/**
 * Payment confirmation queue (plan M5). The buyer reported a payment with a tx hash; an
 * admin checks it on the explorer and enters what actually arrived:
 *   enough → funded · less → underpaid (buyer tops up) · nothing → back to awaiting payment.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

async function paymentRow(ctx: QueryCtx, tx: Doc<"transactions">) {
  const asset = await loadAsset(ctx, tx.assetKey);
  const received = BigInt(tx.amountReceived ?? "0");
  const due = tx.quote ? BigInt(tx.quote.amountDue) : null;
  return {
    id: tx._id,
    ref: tx.ref,
    title: tx.title,
    status: tx.status,
    buyer: await userBrief(ctx, tx.buyerId),
    seller: await userBrief(ctx, tx.sellerId),
    asset: { key: asset.key, symbol: asset.symbol, network: asset.network, decimals: asset.decimals },
    usdCents: tx.priceUsdCents + tx.buyerFeeUsdCents,
    receivingAddress: tx.receivingAddress ?? null,
    receivingAddressUrl: explorerAddress(asset, tx.receivingAddress),
    receivingMemo: tx.receivingMemo ?? null,
    paymentTxHash: tx.paymentTxHash ?? null,
    paymentTxUrl: explorerTx(asset, tx.paymentTxHash),
    submittedAt: tx.paymentSubmittedAt ?? null,
    quote: tx.quote
      ? {
          amountDue: formatUnits(tx.quote.amountDue, asset.decimals),
          usdPerUnit: tx.quote.usdPerUnit,
          expiresAt: tx.quote.expiresAt,
          expiredBeforeSubmit: !!tx.paymentSubmittedAt && tx.paymentSubmittedAt > tx.quote.expiresAt,
        }
      : null,
    isTopup: received > 0n,
    receivedSoFar: received > 0n ? formatUnits(received, asset.decimals) : null,
    shortfall: due !== null && received > 0n && received < due ? formatUnits(due - received, asset.decimals) : null,
  };
}

export const queue = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const submitted = await ctx.db
      .query("transactions")
      .withIndex("by_status", (q) => q.eq("status", "payment_submitted"))
      .take(200);
    const underpaid = await ctx.db
      .query("transactions")
      .withIndex("by_status", (q) => q.eq("status", "underpaid"))
      .take(200);
    const byAge = (a: Doc<"transactions">, b: Doc<"transactions">) => (a.paymentSubmittedAt ?? 0) - (b.paymentSubmittedAt ?? 0);
    return {
      submitted: await Promise.all(submitted.sort(byAge).map((tx) => paymentRow(ctx, tx))),
      underpaid: await Promise.all(underpaid.sort(byAge).map((tx) => paymentRow(ctx, tx))),
    };
  },
});

/**
 * Record what arrived for the latest reported payment (first payment or a top-up).
 * The total received decides funded vs underpaid against the frozen quote.
 */
export const confirm = mutation({
  args: { txId: v.id("transactions"), amount: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const tx = await loadTx(ctx, a.txId);
    assertNotOwnDeal(admin, tx);
    if (tx.status !== "payment_submitted") fail("INVALID_STATE", "This payment has already been handled.");
    if (!tx.quote || !tx.paymentTxHash) fail("INVALID_STATE", "There's no reported payment to confirm.");
    const asset = await loadAsset(ctx, tx.assetKey);
    const units = parseAdminAmount(a.amount, asset.decimals);
    const note = a.note?.trim().slice(0, 1000) || undefined;

    const before = BigInt(tx.amountReceived ?? "0");
    const total = before + units;
    const due = BigInt(tx.quote.amountDue);
    const now = Date.now();

    await ctx.db.insert("holdingsLedger", {
      assetKey: asset.key,
      direction: "in",
      amount: units.toString(),
      txId: tx._id,
      refType: "payment",
      refId: tx.paymentTxHash,
      note: before > 0n ? "top-up" : undefined,
      at: now,
    });

    const fmt = (x: bigint) => `${formatUnits(x, asset.decimals)} ${asset.symbol}`;
    if (total >= due) {
      const over = overpayment(total, due, await getSetting(ctx, "payments.overpayTolerancePct"));
      const flags = over > 0n && !tx.flags.includes("overpaid") ? [...tx.flags, "overpaid"] : tx.flags;
      await applyTransition(ctx, tx, "payment_confirmed", { actor: "admin", userId: admin.user._id }, {
        patch: { amountReceived: total.toString(), deliveryDeadline: now + tx.deliveryWindowDays * DAY, flags },
        data: { received: units.toString(), totalReceived: total.toString(), overpaid: over > 0n ? over.toString() : undefined },
      });
      if (over > 0n) await raiseRisk(ctx, "overpayment", { txId: tx._id }, { excess: over.toString() });
      if (before > 0n) await raiseRisk(ctx, "partial_deposits", { txId: tx._id }, { deposits: "2+" });
      await holdIfHighRisk(ctx, tx._id);
      await audit(ctx, admin, {
        action: "payment.confirm",
        entityType: "transaction",
        entityId: tx._id,
        before: { status: tx.status, amountReceived: tx.amountReceived },
        after: { status: "funded", amountReceived: total.toString(), overpaid: over > 0n ? over.toString() : undefined },
        reason: note,
      });
      await notifyUser(ctx, tx.sellerId, {
        type: "payment_confirmed",
        title: `Payment secured: ${tx.title}`,
        body: `We confirmed the buyer's payment of ${fmt(total)}. It's held in escrow. You can deliver now, within ${tx.deliveryWindowDays} days.`,
        txId: tx._id,
      });
      await notifyUser(ctx, tx.buyerId, {
        type: "payment_confirmed",
        title: `Payment confirmed: ${tx.title}`,
        body: `We received ${fmt(total)}. It's held safely until you accept the delivery.${over > 0n ? ` You overpaid by ${fmt(over)}; the excess will be refunded to your locked wallet when the deal settles.` : ""}`,
        txId: tx._id,
      });
      return { status: "funded" as const };
    }

    await applyTransition(ctx, tx, "payment_underpaid", { actor: "admin", userId: admin.user._id }, {
      patch: { amountReceived: total.toString() },
      data: { received: units.toString(), totalReceived: total.toString(), shortfall: (due - total).toString() },
    });
    await audit(ctx, admin, {
      action: "payment.underpaid",
      entityType: "transaction",
      entityId: tx._id,
      before: { status: tx.status, amountReceived: tx.amountReceived },
      after: { status: "underpaid", amountReceived: total.toString() },
      reason: note,
    });
    await notifyUser(ctx, tx.buyerId, {
      type: "payment_underpaid",
      title: `Payment short: ${tx.title}`,
      body: `We received ${fmt(total)}, which is ${fmt(due - total)} less than the ${fmt(due)} due. Send the difference to the same address and submit the new transaction hash on the deal page.`,
      txId: tx._id,
    });
    await notifyUser(ctx, tx.sellerId, {
      type: "payment_underpaid",
      title: `Buyer paid less than due: ${tx.title}`,
      body: "The buyer's payment was short. We've asked them to top up. Don't deliver until we confirm the payment is secured.",
      txId: tx._id,
    });
    return { status: "underpaid" as const };
  },
});

/**
 * Nothing (or nothing usable) arrived for the reported hash. A first payment goes back to
 * awaiting payment with a fresh window of at least 24 h; a top-up goes back to underpaid.
 */
export const notFound = mutation({
  args: { txId: v.id("transactions"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const tx = await loadTx(ctx, a.txId);
    assertNotOwnDeal(admin, tx);
    if (tx.status !== "payment_submitted") fail("INVALID_STATE", "This payment has already been handled.");
    const now = Date.now();
    const isTopup = BigInt(tx.amountReceived ?? "0") > 0n;
    const data = { txHash: tx.paymentTxHash, reason };

    if (isTopup) {
      await applyTransition(ctx, tx, "payment_underpaid", { actor: "admin", userId: admin.user._id }, {
        patch: { paymentTxHash: undefined, paymentSubmittedAt: undefined },
        data: { ...data, topupNotFound: true },
      });
    } else {
      await applyTransition(ctx, tx, "payment_not_found", { actor: "admin", userId: admin.user._id }, {
        patch: {
          paymentTxHash: undefined,
          paymentSubmittedAt: undefined,
          quote: undefined,
          paymentDeadline: Math.max(tx.paymentDeadline ?? 0, now + DAY),
        },
        data,
      });
    }
    await audit(ctx, admin, {
      action: "payment.not_found",
      entityType: "transaction",
      entityId: tx._id,
      before: { status: tx.status, paymentTxHash: tx.paymentTxHash },
      after: { status: isTopup ? "underpaid" : "awaiting_payment" },
      reason,
    });
    await notifyUser(ctx, tx.buyerId, {
      type: "payment_not_found",
      title: `We couldn't find your payment: ${tx.title}`,
      body: `We couldn't confirm the transaction you reported. Reason: ${reason} Check the hash and network, then submit it again from the deal page.`,
      txId: tx._id,
    });
    return { status: isTopup ? ("underpaid" as const) : ("awaiting_payment" as const) };
  },
});
