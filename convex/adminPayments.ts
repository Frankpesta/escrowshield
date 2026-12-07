import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { assertNotOwnDeal, explorerAddress, explorerTx, loadAsset, loadTx, parseAdminAmount, userBrief } from "./lib/adminView";
import { formatUnits } from "./lib/money";
import { alertAdmins, notifyUser } from "./lib/notify";
import { getSetting } from "./lib/settings";
import { overpayment } from "./lib/settlement";
import { applyTransition, logEvent } from "./lib/transitions";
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

async function depositRow(ctx: QueryCtx, tx: Doc<"transactions">) {
  const d = tx.sellerDeposit!;
  const asset = await loadAsset(ctx, d.assetKey);
  const due = BigInt(d.amountDue);
  const received = BigInt(d.received);
  return {
    id: tx._id,
    ref: tx.ref,
    title: tx.title,
    seller: await userBrief(ctx, tx.sellerId),
    buyer: await userBrief(ctx, tx.buyerId),
    asset: { key: asset.key, symbol: asset.symbol, network: asset.network, decimals: asset.decimals },
    amountDue: formatUnits(due, asset.decimals),
    receivedSoFar: formatUnits(received, asset.decimals),
    remaining: formatUnits(due > received ? due - received : 0n, asset.decimals),
    receivingAddress: d.receivingAddress,
    receivingAddressUrl: explorerAddress(asset, d.receivingAddress),
    receivingMemo: d.receivingMemo ?? null,
    txHash: d.pendingTxHash!,
    txUrl: explorerTx(asset, d.pendingTxHash),
    submittedAt: d.submittedAt ?? null,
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
    // Two-sided swaps: seller deposits reported and waiting for confirmation.
    const funded = await ctx.db.query("transactions").withIndex("by_status", (q) => q.eq("status", "funded")).take(500);
    const deposits = funded.filter((t) => t.sellerDeposit?.pendingTxHash).sort((a, b) => (a.sellerDeposit!.submittedAt ?? 0) - (b.sellerDeposit!.submittedAt ?? 0));
    return {
      submitted: await Promise.all(submitted.sort(byAge).map((tx) => paymentRow(ctx, tx))),
      underpaid: await Promise.all(underpaid.sort(byAge).map((tx) => paymentRow(ctx, tx))),
      swapDeposits: await Promise.all(deposits.map((tx) => depositRow(ctx, tx))),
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
        body: `We received ${fmt(total)}. It's held safely until you accept the delivery.${over > 0n ? ` You overpaid by ${fmt(over)}; the excess goes back to your Es-crow balance when the deal settles.` : ""}`,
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

/**
 * Two-sided swap: record what arrived for the seller's reported deposit. Once the total covers
 * the agreed amount the deal is ready to release (both sides' money is now in escrow);
 * otherwise the seller is asked to send the rest.
 */
export const confirmSwapDeposit = mutation({
  args: { txId: v.id("transactions"), amount: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const tx = await loadTx(ctx, a.txId);
    assertNotOwnDeal(admin, tx);
    const d = tx.sellerDeposit;
    if (!d?.pendingTxHash) fail("INVALID_STATE", "There's no reported swap deposit to confirm.");
    if (tx.status !== "funded") fail("INVALID_STATE", "The deal isn't waiting for the seller's deposit.");
    const asset = await loadAsset(ctx, d.assetKey);
    const units = parseAdminAmount(a.amount, asset.decimals);
    const note = a.note?.trim().slice(0, 1000) || undefined;
    const total = BigInt(d.received) + units;
    const due = BigInt(d.amountDue);
    const now = Date.now();
    await ctx.db.insert("holdingsLedger", {
      assetKey: asset.key,
      direction: "in",
      amount: units.toString(),
      txId: tx._id,
      refType: "payment",
      refId: d.pendingTxHash,
      note: "swap deposit",
      at: now,
    });
    const done = total >= due;
    await ctx.db.patch(tx._id, {
      sellerDeposit: { ...d, received: total.toString(), txHashes: [...d.txHashes, d.pendingTxHash], pendingTxHash: undefined, confirmedAt: done ? now : undefined },
      updatedAt: now,
    });
    const fmt = (x: bigint) => `${formatUnits(x, asset.decimals)} ${asset.symbol}`;
    await audit(ctx, admin, {
      action: "swap_deposit.confirm",
      entityType: "transaction",
      entityId: tx._id,
      before: { received: d.received },
      after: { received: total.toString(), complete: done },
      reason: note,
    });
    if (done) {
      const fresh = (await ctx.db.get(tx._id))!;
      await applyTransition(ctx, fresh, "swap_deposit_confirmed", { actor: "admin", userId: admin.user._id }, {
        data: { received: total.toString() },
      });
      for (const [id, body] of [
        [tx.sellerId, `We confirmed your deposit of ${fmt(total)}. Both sides are now in escrow; our team will release them shortly.`],
        [tx.buyerId, `We confirmed the seller's deposit of ${fmt(total)}. Both sides are now in escrow; our team will release them shortly.`],
      ] as const) {
        await notifyUser(ctx, id, { type: "payment_confirmed", title: `Swap ready: ${tx.title}`, body, txId: tx._id });
      }
      await alertAdmins(ctx, { kind: "release_queue", title: `Ready to release: ${tx.ref}`, body: `Both deposits of the swap "${tx.title}" are confirmed.`, link: "/admin/queue", txId: tx._id });
      return { complete: true };
    }
    await logEvent(ctx, tx._id, "swap_deposit_partial", { actor: "admin", userId: admin.user._id }, { received: total.toString() });
    await notifyUser(ctx, tx.sellerId, {
      type: "payment_underpaid",
      title: `Deposit short: ${tx.title}`,
      body: `We received ${fmt(total)} of the ${fmt(due)} you agreed to deposit. Send the remaining ${fmt(due - total)} to the same address and submit the new transaction hash.`,
      txId: tx._id,
    });
    return { complete: false };
  },
});

export const swapDepositNotFound = mutation({
  args: { txId: v.id("transactions"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const tx = await loadTx(ctx, a.txId);
    assertNotOwnDeal(admin, tx);
    const d = tx.sellerDeposit;
    if (!d?.pendingTxHash) fail("INVALID_STATE", "There's no reported swap deposit.");
    await ctx.db.patch(tx._id, { sellerDeposit: { ...d, pendingTxHash: undefined, submittedAt: undefined }, updatedAt: Date.now() });
    await audit(ctx, admin, { action: "swap_deposit.not_found", entityType: "transaction", entityId: tx._id, before: { pendingTxHash: d.pendingTxHash }, reason });
    await notifyUser(ctx, tx.sellerId, {
      type: "payment_not_found",
      title: `We couldn't find your deposit: ${tx.title}`,
      body: `We couldn't confirm the transfer you reported. Reason: ${reason} Check the hash and network, then submit it again from the deal page.`,
      txId: tx._id,
    });
  },
});
