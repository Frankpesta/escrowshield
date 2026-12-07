import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { assertNotOwnDeal, explorerAddress, explorerTx, loadAsset, loadTx, previewPlans, settleContext, settleKindsFor, viewSettlements, userBrief } from "./lib/adminView";
import { formatUnits } from "./lib/money";
import { notifyUser } from "./lib/notify";
import { settlementsOf } from "./lib/settlementStore";
import { openHighRisk } from "./lib/risk";
import { applyTransition, canTransition, type TxStatus } from "./lib/transitions";
import { txStatus } from "./schema";

/** Admin transactions module (plan M5): search, full record, internal notes, holds. */

const NOTE_MAX = 2000;

export const list = query({
  args: {
    status: v.optional(txStatus),
    search: v.optional(v.string()),
    flagged: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    const limit = Math.min(Math.max(a.limit ?? 50, 1), 500);
    const q = a.search?.trim() ?? "";
    let rows: Doc<"transactions">[];
    if (/^ES-[A-Z0-9]+$/i.test(q)) {
      const one = await ctx.db
        .query("transactions")
        .withIndex("by_ref", (x) => x.eq("ref", q.toUpperCase()))
        .unique();
      rows = one ? [one] : [];
    } else if (q) {
      rows = await ctx.db
        .query("transactions")
        .withSearchIndex("search_title", (x) => (a.status ? x.search("title", q).eq("status", a.status) : x.search("title", q)))
        .take(limit);
    } else if (a.status) {
      rows = await ctx.db
        .query("transactions")
        .withIndex("by_status", (x) => x.eq("status", a.status!))
        .order("desc")
        .take(limit);
    } else {
      rows = await ctx.db.query("transactions").order("desc").take(limit);
    }
    if (a.flagged) rows = rows.filter((r) => r.flags.some((f) => !f.startsWith("remind")) || r.refundDue);
    const users = new Map<Id<"users">, string>();
    const name = async (id: Id<"users"> | undefined) => {
      if (!id) return null;
      if (!users.has(id)) users.set(id, (await ctx.db.get(id))?.username ?? "?");
      return users.get(id)!;
    };
    return await Promise.all(
      rows.map(async (t) => ({
        id: t._id,
        ref: t.ref,
        title: t.title,
        status: t.status,
        category: t.category,
        priceUsdCents: t.priceUsdCents,
        assetKey: t.assetKey,
        buyer: await name(t.buyerId),
        seller: await name(t.sellerId),
        flags: t.flags.filter((f) => !f.startsWith("remind")),
        refundDue: t.refundDue,
        createdAt: t._creationTime,
        updatedAt: t.updatedAt,
      })),
    );
  },
});

/** Everything about one deal, including internal-only records. */
export const get = query({
  args: { id: v.id("transactions") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const tx = await ctx.db.get(id);
    if (!tx) return null;
    const asset = await loadAsset(ctx, tx.assetKey);
    const [events, versions, deliveries, disputes, settlements, ledger, notes, risks] = await Promise.all([
      ctx.db.query("txEvents").withIndex("by_tx_at", (q) => q.eq("txId", id)).collect(),
      ctx.db.query("termsVersions").withIndex("by_tx_version", (q) => q.eq("txId", id)).collect(),
      ctx.db.query("deliveries").withIndex("by_tx", (q) => q.eq("txId", id)).collect(),
      ctx.db.query("disputes").withIndex("by_tx", (q) => q.eq("txId", id)).collect(),
      settlementsOf(ctx, id),
      ctx.db.query("holdingsLedger").withIndex("by_tx", (q) => q.eq("txId", id)).collect(),
      ctx.db.query("txNotes").withIndex("by_tx_at", (q) => q.eq("txId", id)).collect(),
      ctx.db.query("riskEvents").withIndex("by_tx", (q) => q.eq("txId", id)).collect(),
    ]);
    const names = new Map<string, string>();
    const nameOf = async (uid: Id<"users"> | undefined) => {
      if (!uid) return null;
      if (!names.has(uid)) names.set(uid, (await ctx.db.get(uid))?.username ?? "?");
      return names.get(uid)!;
    };
    const fmt = (units: string | undefined) => (units ? formatUnits(units, asset.decimals) : null);
    const hasMoney = BigInt(tx.amountReceived ?? "0") > 0n && !!tx.quote;
    const c = hasMoney ? await settleContext(ctx, tx) : null;
    const open = settlements.filter((s) => s.status !== "cancelled");

    return {
      id: tx._id,
      ref: tx.ref,
      title: tx.title,
      description: tx.description,
      category: tx.category,
      status: tx.status,
      statusBeforeHold: tx.statusBeforeHold ?? null,
      holdReason: tx.holdReason ?? null,
      resolution: tx.resolution ?? null,
      flags: tx.flags,
      refundDue: tx.refundDue,
      cancelRequest: tx.cancelRequest ? { at: tx.cancelRequest.at, reason: tx.cancelRequest.reason } : null,
      createdAt: tx._creationTime,
      updatedAt: tx.updatedAt,
      creatorRole: tx.creatorRole,
      buyer: await userBrief(ctx, tx.buyerId),
      seller: await userBrief(ctx, tx.sellerId),
      inviteEmail: tx.inviteEmail ?? null,
      asset: { key: asset.key, symbol: asset.symbol, network: asset.network, decimals: asset.decimals },
      money: {
        priceUsdCents: tx.priceUsdCents,
        feeUsdCents: tx.feeUsdCents,
        buyerFeeUsdCents: tx.buyerFeeUsdCents,
        sellerFeeUsdCents: tx.sellerFeeUsdCents,
        feePayer: tx.feePayer,
        quote: tx.quote ? { ...tx.quote, amountDue: fmt(tx.quote.amountDue) } : null,
        amountReceived: fmt(tx.amountReceived),
        platformFee: c ? formatUnits(c.feeUnits, asset.decimals) : null,
        payoutAmount: fmt(tx.payoutAmount),
        refundAmount: fmt(tx.refundAmount),
      },
      swapDetails: tx.swapDetails ?? null,
      deliveryWindowDays: tx.deliveryWindowDays,
      deadlines: { invite: tx.inviteExpiresAt ?? null, payment: tx.paymentDeadline ?? null, delivery: tx.deliveryDeadline ?? null },
      addresses: {
        receiving: tx.receivingAddress ?? null,
        receivingUrl: explorerAddress(asset, tx.receivingAddress),
        receivingMemo: tx.receivingMemo ?? null,
        sellerPayout: tx.sellerPayoutAddress ?? null,
        sellerPayoutUrl: explorerAddress(asset, tx.sellerPayoutAddress),
        sellerPayoutMemo: tx.sellerPayoutMemo ?? null,
        buyerRefund: tx.buyerRefundAddress ?? null,
        buyerRefundUrl: explorerAddress(asset, tx.buyerRefundAddress),
        buyerRefundMemo: tx.buyerRefundMemo ?? null,
      },
      hashes: {
        payment: tx.paymentTxHash ?? null,
        paymentUrl: explorerTx(asset, tx.paymentTxHash),
        payout: tx.payoutTxHash ?? null,
        payoutUrl: explorerTx(asset, tx.payoutTxHash),
        refund: tx.refundTxHash ?? null,
        refundUrl: explorerTx(asset, tx.refundTxHash),
      },
      actions: {
        hold: canTransition("hold", tx.status),
        releaseHold: canTransition("release_hold", tx.status),
        settleKinds: open.length ? [] : settleKindsFor(tx.status),
        cancelPrepared: open.length > 0 && open.every((s) => s.status === "pending"),
      },
      preview: c && !open.length ? await previewPlans(ctx, tx, c) : {},
      settlements: await Promise.all((await viewSettlements(ctx, settlements)).map(async (s, i) => ({ ...s, paidBy: await nameOf(settlements[i]!.paidBy), createdBy: await nameOf(settlements[i]!.createdBy) }))),
      ledger: ledger.map((l) => ({ id: l._id, direction: l.direction, amount: formatUnits(l.amount, asset.decimals), refType: l.refType, refId: l.refId ?? null, note: l.note ?? null, at: l.at })),
      risks: risks.map((r) => ({ id: r._id, rule: r.rule, severity: r.severity, resolved: r.resolved, details: r.details ?? null, at: r.at })),
      disputeId: disputes.at(-1)?._id ?? null,
      notes: await Promise.all(notes.map(async (n) => ({ id: n._id, body: n.body, by: await nameOf(n.authorId), at: n.at }))),
      versions: await Promise.all(
        versions.map(async (x) => ({
          version: x.version,
          status: x.status,
          by: await nameOf(x.proposedBy),
          message: x.message ?? null,
          priceUsdCents: x.snapshot.priceUsdCents,
          feePayer: x.snapshot.feePayer,
          deliveryWindowDays: x.snapshot.deliveryWindowDays,
          at: x.at,
        })),
      ),
      deliveries: await Promise.all(
        deliveries.map(async (d) => ({
          method: d.method,
          notes: d.notes,
          txHash: d.txHash ?? null,
          at: d.markedAt,
          files: (
            await Promise.all(
              d.proofAttachmentIds.map(async (aid) => {
                const f = await ctx.db.get(aid);
                return f && { id: f._id, fileName: f.fileName, size: f.size, url: await ctx.storage.getUrl(f.storageId) };
              }),
            )
          ).filter((f): f is NonNullable<typeof f> => !!f),
        })),
      ),
      disputes: await Promise.all(
        disputes.map(async (d) => ({ reason: d.reason, description: d.description, status: d.status, outcome: d.outcome ?? null, by: await nameOf(d.openedBy), at: d.openedAt })),
      ),
      events: await Promise.all(
        events.map(async (e) => ({
          id: e._id,
          type: e.type,
          from: e.fromStatus ?? null,
          to: e.toStatus ?? null,
          actorType: e.actorType,
          actor: await nameOf(e.actorId),
          data: e.data ?? null,
          at: e.at,
        })),
      ),
    };
  },
});

export const addNote = mutation({
  args: { txId: v.id("transactions"), body: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const body = a.body.trim();
    if (body.length < 2 || body.length > NOTE_MAX) fail("INVALID", `Write a note of 2–${NOTE_MAX} characters.`);
    const tx = await loadTx(ctx, a.txId);
    await ctx.db.insert("txNotes", { txId: tx._id, authorId: admin.user._id, body, at: Date.now() });
    await audit(ctx, admin, { action: "tx.note", entityType: "transaction", entityId: tx._id, after: { body } });
  },
});

export const hold = mutation({
  args: { txId: v.id("transactions"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const tx = await loadTx(ctx, a.txId);
    assertNotOwnDeal(admin, tx);
    await applyTransition(ctx, tx, "hold", { actor: "admin", userId: admin.user._id }, { patch: { holdReason: reason }, data: { reason } });
    await audit(ctx, admin, { action: "tx.hold", entityType: "transaction", entityId: tx._id, before: { status: tx.status }, after: { status: "on_hold" }, reason });
    for (const id of [tx.buyerId, tx.sellerId]) {
      await notifyUser(ctx, id, {
        type: "deal_on_hold",
        title: `Deal on hold: ${tx.title}`,
        body: "Our team has paused this deal while we review it. The funds stay safely in escrow. We'll contact you if we need anything.",
        txId: tx._id,
      });
    }
  },
});

export const releaseHold = mutation({
  args: { txId: v.id("transactions"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const tx = await loadTx(ctx, a.txId);
    assertNotOwnDeal(admin, tx);
    if ((await openHighRisk(ctx, tx._id)).length) fail("RISK_OPEN", "Clear this deal's high-risk flags on the Risk page before releasing the hold.");
    const back = tx.statusBeforeHold as TxStatus | undefined;
    await applyTransition(ctx, tx, "release_hold", { actor: "admin", userId: admin.user._id }, { patch: { holdReason: undefined }, data: { reason } });
    await audit(ctx, admin, { action: "tx.release_hold", entityType: "transaction", entityId: tx._id, before: { status: "on_hold" }, after: { status: back }, reason });
    for (const id of [tx.buyerId, tx.sellerId]) {
      await notifyUser(ctx, id, {
        type: "deal_hold_released",
        title: `Deal resumed: ${tx.title}`,
        body: "Our review is finished and the deal has resumed where it left off.",
        txId: tx._id,
      });
    }
  },
});

