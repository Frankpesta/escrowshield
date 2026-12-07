import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail, type AuthedAdmin } from "./auth";
import { audit, requireReason } from "./audit";
import { settleContext, settleKindsFor, assertNotOwnDeal } from "./adminView";
import { planSettlement, type SettleKind } from "./settlement";
import { applyTransition, logEvent } from "./transitions";
import { adjust } from "./balances";
import { formatUnits } from "./money";
import { notifyUser } from "./notify";

/** Settlement rows of one deal (all statuses), in the order they were prepared. */
export async function settlementsOf(ctx: QueryCtx, txId: Id<"transactions">) {
  const rows = await ctx.db
    .query("settlements")
    .withIndex("by_tx_kind", (q) => q.eq("txId", txId))
    .collect();
  return rows.sort((a, b) => a._creationTime - b._creationTime);
}

/** Cancel unpaid settlement rows and clear the deal's decision. */
export async function cancelPending(ctx: MutationCtx, tx: Doc<"transactions">, pending: Doc<"settlements">[]) {
  for (const s of pending) await ctx.db.patch(s._id, { status: "cancelled" });
  await ctx.db.patch(tx._id, { resolution: undefined, updatedAt: Date.now() });
}

type Kind = Doc<"settlements">["kind"];

/**
 * Compute and record who gets what, and why (release queue and dispute decisions share
 * this). Amounts come from the frozen quote. Nothing moves until `creditPrepared`, which
 * credits the parties' in-app balances (money model v3).
 */
export async function prepareSettlement(
  ctx: MutationCtx,
  admin: AuthedAdmin,
  tx: Doc<"transactions">,
  a: { kind: SettleKind; sellerPercent?: number; reason: string },
): Promise<{ settlementIds: Id<"settlements">[] }> {
    assertNotOwnDeal(admin, tx);
    const reason = requireReason(a.reason);
    if (!settleKindsFor(tx.status).includes(a.kind)) {
      fail("INVALID_STATE", `A ${a.kind} isn't possible while the deal is ${tx.status.replace(/_/g, " ")}.`);
    }
    const existing = (await settlementsOf(ctx, tx._id)).filter((s) => s.status !== "cancelled");
    if (existing.length) fail("ALREADY_PREPARED", "Settlement is already prepared for this deal. Cancel it first to change the decision.");

    let sellerBps = 0;
    if (a.kind === "split") {
      const pct = a.sellerPercent;
      if (pct === undefined || !Number.isFinite(pct) || pct <= 0 || pct >= 100) fail("INVALID", "For a split, give the seller a share between 0 and 100%.");
      sellerBps = Math.round(pct * 100);
    }

    const c = await settleContext(ctx, tx);
    if (c.received <= 0n) fail("NOTHING_RECEIVED", "No payment has been confirmed on this deal.");
    let plan;
    try {
      plan = planSettlement(a.kind, c, sellerBps);
    } catch (e) {
      fail("INVALID", (e as Error).message);
    }

    const seller = tx.sellerId ?? fail("INVALID_STATE", "This deal has no seller.");
    const buyer = tx.buyerId ?? fail("INVALID_STATE", "This deal has no buyer.");
    const rows: { kind: Kind; amount: bigint; recipientId: Id<"users"> }[] = [];
    if (a.kind === "release") rows.push({ kind: "release", amount: plan.toSeller, recipientId: seller });
    if (a.kind === "refund") rows.push({ kind: "refund", amount: plan.toBuyer, recipientId: buyer });
    if (a.kind === "split") {
      rows.push({ kind: "split_release", amount: plan.toSeller, recipientId: seller });
      rows.push({ kind: "split_refund", amount: plan.toBuyer, recipientId: buyer });
    }
    if (plan.overpayRefund > 0n) rows.push({ kind: "overpay_refund", amount: plan.overpayRefund, recipientId: buyer });

    // Two-sided swap: the seller's deposit (a different coin) settles with the decision.
    const dep = tx.sellerDeposit;
    const depReceived = BigInt(dep?.received ?? "0");
    const swapRows: { kind: Kind; amount: bigint; recipientId: Id<"users"> }[] = [];
    if (dep && depReceived > 0n) {
      if (a.kind === "split") fail("INVALID", "A swap can't be split once the seller's coins are in escrow. Release or refund it.");
      if (a.kind === "release") {
        if (!dep.confirmedAt) fail("INVALID_STATE", "The seller's deposit isn't confirmed yet.");
        const due = BigInt(dep.amountDue);
        swapRows.push({ kind: "swap_delivery", amount: due, recipientId: buyer });
        if (depReceived > due) swapRows.push({ kind: "swap_return", amount: depReceived - due, recipientId: seller });
      } else {
        swapRows.push({ kind: "swap_return", amount: depReceived, recipientId: seller });
      }
    } else if (dep && a.kind === "release") {
      fail("INVALID_STATE", "The seller hasn't deposited the swap coins yet.");
    }
    const payable = rows.filter((r) => r.amount > 0n);
    if (!payable.length) fail("INVALID", "There's nothing to credit for this decision.");

    const now = Date.now();
    const ids: Id<"settlements">[] = [];
    const all = [...payable.map((r) => ({ ...r, assetKey: c.asset.key })), ...swapRows.map((r) => ({ ...r, assetKey: dep!.assetKey }))];
    for (const r of all) {
      ids.push(
        await ctx.db.insert("settlements", {
          kind: r.kind,
          txId: tx._id,
          assetKey: r.assetKey,
          amount: r.amount.toString(),
          recipientId: r.recipientId,
          reason,
          status: "pending",
          createdBy: admin.user._id,
          createdAt: now,
        }),
      );
    }
    await ctx.db.patch(tx._id, { resolution: a.kind, updatedAt: now });
    const summary = all.map((r) => ({ kind: r.kind, assetKey: r.assetKey, amount: r.amount.toString(), recipientId: r.recipientId }));
    await logEvent(ctx, tx._id, "settlement_prepared", { actor: "admin", userId: admin.user._id }, { decision: a.kind, sellerBps: a.kind === "split" ? sellerBps : undefined });
    await audit(ctx, admin, {
      action: "settlement.prepare",
      entityType: "transaction",
      entityId: tx._id,
      before: { status: tx.status },
      after: { decision: a.kind, sellerBps: a.kind === "split" ? sellerBps : undefined, platformFee: plan.platformFee.toString(), rows: summary },
      reason,
    });
    return { settlementIds: ids };
}

const ENTRY_KIND: Record<Kind, "deal_payout" | "deal_refund" | "overpay_refund" | "swap_received" | "swap_returned"> = {
  release: "deal_payout",
  split_release: "deal_payout",
  refund: "deal_refund",
  split_refund: "deal_refund",
  overpay_refund: "overpay_refund",
  swap_delivery: "swap_received",
  swap_return: "swap_returned",
};

/** Who a settlement row credits when it predates `recipientId`. */
const SELLER_KINDS: Kind[] = ["release", "split_release", "swap_return"];

/**
 * Step 2 of a settlement (money model v3): credit every prepared row to its recipient's
 * in-app balance and settle the deal. Replaces "mark paid": no crypto leaves the company
 * wallet here; it leaves when a withdrawal is approved.
 */
export async function creditPrepared(ctx: MutationCtx, admin: AuthedAdmin, tx: Doc<"transactions">) {
  assertNotOwnDeal(admin, tx);
  if (tx.status === "on_hold") fail("ON_HOLD", "The deal is on hold. Release the hold first.");
  const rows = (await settlementsOf(ctx, tx._id)).filter((r) => r.status === "pending");
  if (!rows.length) fail("INVALID_STATE", "There's no prepared settlement to credit. Prepare one first.");
  const assets = new Map<string, Doc<"assets"> | null>();
  for (const r of rows) if (!assets.has(r.assetKey)) assets.set(r.assetKey, await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", r.assetKey)).unique());
  const now = Date.now();

  for (const r of rows) {
    const recipient = r.recipientId ?? (SELLER_KINDS.includes(r.kind) ? tx.sellerId : tx.buyerId);
    if (!recipient) fail("INVALID_STATE", "A settlement row has no recipient.");
    await ctx.db.patch(r._id, { status: "paid", paidBy: admin.user._id, paidAt: now, recipientId: recipient });
    await adjust(ctx, { userId: recipient, assetKey: r.assetKey, available: BigInt(r.amount), kind: ENTRY_KIND[r.kind], txId: tx._id, settlementId: r._id });
  }

  const payout = rows.find((r) => r.kind === "release" || r.kind === "split_release");
  const refund = rows.find((r) => r.kind === "refund" || r.kind === "split_refund") ?? rows.find((r) => r.kind === "overpay_refund");
  const decision = tx.resolution as SettleKind | undefined;
  if (decision === "refund") {
    await applyTransition(ctx, tx, "mark_refunded", { actor: "admin", userId: admin.user._id }, {
      patch: { refundAmount: refund?.amount, refundDue: false },
      data: { amount: refund?.amount, toBalance: true },
    });
  } else {
    await applyTransition(ctx, tx, "mark_released", { actor: "admin", userId: admin.user._id }, {
      patch: { payoutAmount: payout?.amount, refundAmount: refund?.amount, refundDue: false },
      data: { decision, toBalance: true },
    });
    for (const id of [tx.sellerId, tx.buyerId]) {
      const u = id && (await ctx.db.get(id));
      if (u) await ctx.db.patch(u._id, { completedCount: u.completedCount + 1 });
    }
  }

  // A disputed deal that settles closes its dispute with the decision taken.
  const dispute = await ctx.db.query("disputes").withIndex("by_tx", (q) => q.eq("txId", tx._id)).order("desc").first();
  if (dispute && dispute.status !== "resolved" && decision && decision !== "split") {
    // Release = the buyer lost the dispute; refund = the seller lost it.
    const loser = decision === "release" ? tx.buyerId : tx.sellerId;
    const u = loser && (await ctx.db.get(loser));
    if (u) await ctx.db.patch(u._id, { disputesLost: (u.disputesLost ?? 0) + 1 });
  }
  if (dispute && dispute.status !== "resolved" && decision) {
    await ctx.db.patch(dispute._id, {
      status: "resolved",
      outcome: decision,
      decidedBy: admin.user._id,
      resolvedAt: now,
      splitSellerAmount: decision === "split" ? payout?.amount : undefined,
      splitBuyerAmount: decision === "split" ? rows.find((r) => r.kind === "split_refund")?.amount : undefined,
    });
  }

  await audit(ctx, admin, {
    action: "settlement.credit",
    entityType: "transaction",
    entityId: tx._id,
    before: { status: tx.status },
    after: { decision, rows: rows.map((r) => ({ id: r._id, kind: r.kind, amount: r.amount })) },
  });

  // Tell each party what reached their balance (possibly two coins in a swap).
  const credited = new Map<string, Map<string, bigint>>();
  for (const r of rows) {
    const id = r.recipientId ?? (SELLER_KINDS.includes(r.kind) ? tx.sellerId : tx.buyerId);
    if (!id) continue;
    const per = credited.get(id) ?? new Map<string, bigint>();
    per.set(r.assetKey, (per.get(r.assetKey) ?? 0n) + BigInt(r.amount));
    credited.set(id, per);
  }
  const describe = (per: Map<string, bigint>) =>
    [...per.entries()]
      .map(([key, units]) => {
        const a = assets.get(key);
        return a ? `${formatUnits(units, a.decimals)} ${a.symbol}` : units.toString();
      })
      .join(" and ");
  for (const id of [tx.sellerId, tx.buyerId]) {
    if (!id) continue;
    const per = credited.get(id);
    const amount = per ? describe(per) : null;
    await notifyUser(ctx, id, {
      type: amount ? "balance_credited" : decision === "refund" ? "deal_refunded" : "deal_completed",
      title: amount ? `${amount} added to your balance` : `${decision === "refund" ? "Deal refunded" : "Deal settled"}: ${tx.title}`,
      body: amount
        ? `From "${tx.title}" (${tx.ref}). You can withdraw it to one of your saved wallets from your Balance page.`
        : decision === "refund"
          ? "The buyer has been refunded and the deal is closed."
          : "The deal is settled and closed. Thanks for using Es-crow.",
      txId: tx._id,
    });
  }
}
