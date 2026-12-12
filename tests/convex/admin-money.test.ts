/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFunctionReference } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { overpayment, planSettlement } from "../../convex/lib/settlement";
import { expectCode, getTx, makeUser, setup, type T } from "./helpers";
import { BUYER_WALLET, COMPANY, DAY, deliverAndAccept, hash, HOUR, reportedPayment, SELLER_WALLET, world, baseDraft } from "./fixtures";
import * as adminPayments from "../../convex/adminPayments";
import * as adminSettlements from "../../convex/adminSettlements";
import * as adminTransactions from "../../convex/adminTransactions";
import * as adminAudit from "../../convex/adminAudit";
import * as adminReports from "../../convex/adminReports";
import * as adminSettings from "../../convex/adminSettings";
import * as adminDisputes from "../../convex/adminDisputes";
import * as adminRisk from "../../convex/adminRisk";
import * as adminAlerts from "../../convex/adminAlerts";
import * as adminUsers from "../../convex/adminUsers";
import * as adminPlatform from "../../convex/adminPlatform";
import * as adminSupport from "../../convex/adminSupport";
import * as adminTeam from "../../convex/adminTeam";
import * as adminContent from "../../convex/adminContent";
import * as adminWithdrawals from "../../convex/adminWithdrawals";

/** M5 "done when": release, refund, split, underpay → top-up and overpay all work;
 *  marking paid twice is impossible; the audit log has every action. */

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const DUE = "1537.5"; // $1,500 + 2.5% (half the 5% fee) at $1/USDT

async function auditActions(t: T) {
  return (await t.run((ctx) => ctx.db.query("auditLog").collect())).map((a) => a.action);
}
/** In creation order (the index sorts by kind). */
const settlementsOf = async (t: T, id: Id<"transactions">) =>
  (await t.run((ctx) => ctx.db.query("settlements").withIndex("by_tx_kind", (q) => q.eq("txId", id)).collect())).sort((a, b) => a._creationTime - b._creationTime);

describe("settlement maths", () => {
  const base = { received: 1_548_750_000n, due: 1_548_750_000n, feeUnits: 48_750_000n, tolerancePct: 0.5 };

  it("release pays the price minus the seller's share of the fee; refund returns everything", () => {
    expect(planSettlement("release", base)).toEqual({ toSeller: 1_500_000_000n, toBuyer: 0n, overpayRefund: 0n, platformFee: 48_750_000n });
    expect(planSettlement("refund", base).toBuyer).toBe(1_548_750_000n);
  });

  it("split takes the fee first and never loses a unit to rounding", () => {
    const p = planSettlement("split", base, 3_333);
    expect(p.toSeller + p.toBuyer + p.platformFee).toBe(base.received);
    expect(p.toSeller).toBe(499_950_000n);
  });

  it("overpayment inside the tolerance stays; above it is refunded", () => {
    expect(overpayment(1_000_000n + 5_000n, 1_000_000n, 0.5)).toBe(0n);
    expect(overpayment(1_000_000n + 5_001n, 1_000_000n, 0.5)).toBe(5_001n);
  });

  it("refuses release or split on an underpaid deal", () => {
    expect(() => planSettlement("release", { ...base, received: 1n })).toThrow();
    expect(() => planSettlement("split", { ...base, received: 1n }, 5_000)).toThrow();
  });
});

describe("payment confirmation", () => {
  it("full payment funds the deal, records the ledger and the audit entry", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    const q = await w.admin.client.query(api.adminPayments.queue, {});
    expect(q.submitted.map((r) => r.ref)).toHaveLength(1);
    expect(q.submitted[0]!.quote?.amountDue).toBe(DUE);

    expect(await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE })).toEqual({ status: "funded" });
    const tx = (await getTx(t, w.id))!;
    expect(tx.status).toBe("funded");
    expect(tx.amountReceived).toBe("1537500000");
    expect(Math.abs(tx.deliveryDeadline! - (Date.now() + 7 * DAY))).toBeLessThan(1000);
    const ledger = await t.run((ctx) => ctx.db.query("holdingsLedger").collect());
    expect(ledger).toMatchObject([{ direction: "in", amount: "1537500000", refId: hash("a") }]);
    expect(await auditActions(t)).toContain("payment.confirm");

    await expectCode(w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE }), "INVALID_STATE");
  });

  it("validates the amount the admin types", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    for (const amount of ["0", "-1", "abc", "1.1234567"]) {
      await expectCode(w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount }), "INVALID_AMOUNT");
    }
  });

  it("underpay → top-up → funded, and a hash can't be reused for the top-up", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: "1000" });
    let tx = (await getTx(t, w.id))!;
    expect(tx.status).toBe("underpaid");
    const info = await w.buyer.client.query(api.payments.info, { txId: w.id });
    expect(info.shortfallDisplay).toBe("537.5");

    await expectCode(w.buyer.client.mutation(api.payments.submitTopup, { txId: w.id, txHash: hash("a") }), "HASH_USED");
    await expectCode(w.seller.client.mutation(api.payments.submitTopup, { txId: w.id, txHash: hash("b") }), "FORBIDDEN");
    await w.buyer.client.mutation(api.payments.submitTopup, { txId: w.id, txHash: hash("b") });
    expect((await getTx(t, w.id))!.status).toBe("payment_submitted");
    const row = (await w.admin.client.query(api.adminPayments.queue, {})).submitted[0]!;
    expect(row.isTopup).toBe(true);
    expect(row.shortfall).toBe("537.5");

    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: "537.5" });
    tx = (await getTx(t, w.id))!;
    expect(tx.status).toBe("funded");
    expect(tx.amountReceived).toBe("1537500000");
    expect(await auditActions(t)).toEqual(expect.arrayContaining(["payment.underpaid", "payment.confirm"]));
  });

  it("not found sends a first payment back to awaiting payment with a fresh window; a top-up back to underpaid", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    await expectCode(w.admin.client.mutation(api.adminPayments.notFound, { txId: w.id, reason: "no" }), "INVALID");
    await w.admin.client.mutation(api.adminPayments.notFound, { txId: w.id, reason: "No such transaction on Tronscan." });
    let tx = (await getTx(t, w.id))!;
    expect(tx.status).toBe("awaiting_payment");
    expect(tx.paymentTxHash).toBeUndefined();
    expect(tx.quote).toBeUndefined();
    expect(tx.paymentDeadline).toBeGreaterThanOrEqual(Date.now() + DAY);

    // The buyer can resubmit (the same hash was never recorded as received).
    await w.buyer.client.mutation(api.payments.refreshQuote, { txId: w.id });
    await w.buyer.client.mutation(api.payments.submit, { txId: w.id, txHash: hash("a") });
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: "100" });
    await w.buyer.client.mutation(api.payments.submitTopup, { txId: w.id, txHash: hash("c") });
    await w.admin.client.mutation(api.adminPayments.notFound, { txId: w.id, reason: "Top-up not on chain yet." });
    tx = (await getTx(t, w.id))!;
    expect(tx.status).toBe("underpaid");
    expect(tx.amountReceived).toBe("100000000");
  });
});

describe("release & refund (to balances)", () => {
  async function accepted(t: T, amount = DUE) {
    const w = await reportedPayment(t);
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount });
    await deliverAndAccept(t, w, w.id);
    return w;
  }
  const balanceOf = (t: T, userId: Id<"users">) =>
    t.run(async (ctx) => {
      const b = await ctx.db.query("balances").withIndex("by_user_asset", (q) => q.eq("userId", userId).eq("assetKey", "USDT_TRON")).unique();
      return { available: b?.available ?? "0", pending: b?.pending ?? "0" };
    });

  it("release: prepare → credit puts the seller's share in their balance and completes the deal, once only", async () => {
    const t = setup();
    const w = await accepted(t);
    const q = await w.admin.client.query(api.adminSettlements.queue, {});
    expect(q.release[0]!.preview.release).toMatchObject({ toSeller: "1462.5", platformFee: "75" });

    await expectCode(w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id }), "INVALID_STATE");
    await expectCode(w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "refund", reason: "Testing refund" }), "INVALID_STATE");
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Buyer accepted delivery." });
    await expectCode(w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Again please" }), "ALREADY_PREPARED");
    const [row] = await settlementsOf(t, w.id);
    expect(row).toMatchObject({ kind: "release", amount: "1462500000", recipientId: w.seller.userId, status: "pending" });

    expect(await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id })).toEqual({ settled: true });
    await expectCode(w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id }), "INVALID_STATE");
    expect(await balanceOf(t, w.seller.userId)).toEqual({ available: "1462500000", pending: "0" });
    expect(await balanceOf(t, w.buyer.userId)).toEqual({ available: "0", pending: "0" });

    const tx = (await getTx(t, w.id))!;
    expect(tx).toMatchObject({ status: "completed", payoutAmount: "1462500000", resolution: "release" });
    expect((await t.run((ctx) => ctx.db.get(w.seller.userId)))!.completedCount).toBe(1);
    await expectCode(w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Pay twice?" }), "INVALID_STATE");

    // Nothing has left the company wallet yet: the seller's balance is owed until withdrawn.
    const [h] = await w.admin.client.query(api.adminReports.holdings, {});
    expect(h).toMatchObject({ totalIn: DUE, totalOut: "0", ledgerBalance: DUE, heldForDeals: "0", heldInBalances: "1462.5", retained: "75", mismatch: false });
  });

  it("overpayment above tolerance goes back to the buyer's balance with the release", async () => {
    const t = setup();
    const w = await accepted(t, "1600");
    expect((await getTx(t, w.id))!.flags).toContain("overpaid");
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Buyer accepted delivery." });
    const rows = await settlementsOf(t, w.id);
    expect(rows.map((r) => [r.kind, r.amount, r.recipientId])).toEqual([
      ["release", "1462500000", w.seller.userId],
      ["overpay_refund", "62500000", w.buyer.userId],
    ]);
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect((await getTx(t, w.id))!).toMatchObject({ status: "completed", refundAmount: "62500000" });
    expect((await balanceOf(t, w.buyer.userId)).available).toBe("62500000");
  });

  it("overpayment inside tolerance goes to the seller with no extra row", async () => {
    const t = setup();
    // 2.5 over 1537.5 is within the 0.5% tolerance (7.69).
    const w = await accepted(t, "1540");
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Buyer accepted delivery." });
    expect((await settlementsOf(t, w.id)).map((r) => r.amount)).toEqual(["1465000000"]);
  });

  it("refund after a missed delivery window returns everything to the buyer's balance", async () => {
    const t = setup();
    const w = await reportedPayment(t, { deliveryWindowDays: 1 });
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE });
    vi.setSystemTime(Date.now() + 2 * DAY); // past the 1-day window, inside the session lifetime
    await w.buyer.client.mutation(api.deliveries.requestCancel, { txId: w.id, reason: "Nothing arrived." });
    w.admin = await makeUser(t, { username: "boss2", admin: true }); // admin sessions idle out after 30 min
    const q = await w.admin.client.query(api.adminSettlements.queue, {});
    expect(q.refund.map((r) => r.id)).toEqual([w.id]);
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "refund", reason: "Seller missed the delivery window." });
    expect((await settlementsOf(t, w.id))[0]).toMatchObject({ kind: "refund", amount: "1537500000", recipientId: w.buyer.userId });
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect((await getTx(t, w.id))!).toMatchObject({ status: "refunded", refundDue: false, refundAmount: "1537500000" });
    expect((await balanceOf(t, w.buyer.userId)).available).toBe("1537500000");
  });

  it("an underpaid deal can be refunded what was received", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: "700" });
    await expectCode(w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Not allowed here" }), "INVALID_STATE");
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "refund", reason: "Buyer never topped up." });
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect((await getTx(t, w.id))!).toMatchObject({ status: "refunded", refundAmount: "700000000" });
  });

  it("split on a dispute credits both sides, closes the dispute, and can be cancelled before crediting", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE });
    await deliverAndAccept(t, w, w.id, false);
    await w.buyer.client.mutation(api.deliveries.openDispute, { txId: w.id, reason: "not_as_described", description: "The domain had expired DNS and missing records." });

    await expectCode(w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "split", sellerPercent: 100, reason: "Split it" }), "INVALID");
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "split", sellerPercent: 50, reason: "Wrong share" });
    await w.admin.client.mutation(api.adminSettlements.cancelPrepared, { txId: w.id, reason: "Wrong share chosen" });
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "split", sellerPercent: 60, reason: "Partly as described." });
    const rows = (await settlementsOf(t, w.id)).filter((r) => r.status === "pending");
    expect(rows.map((r) => [r.kind, r.amount])).toEqual([
      ["split_release", "877500000"],
      ["split_refund", "585000000"],
    ]);
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect((await getTx(t, w.id))!).toMatchObject({ status: "completed", resolution: "split", payoutAmount: "877500000", refundAmount: "585000000" });
    expect((await balanceOf(t, w.seller.userId)).available).toBe("877500000");
    expect((await balanceOf(t, w.buyer.userId)).available).toBe("585000000");
    const dispute = await t.run((ctx) => ctx.db.query("disputes").first());
    expect(dispute).toMatchObject({ status: "resolved", outcome: "split", splitSellerAmount: "877500000", splitBuyerAmount: "585000000" });
  });

  it("a dispute opened after a release is prepared voids the uncredited release", async () => {
    const t = setup();
    const w = await accepted(t);
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Buyer accepted delivery." });
    await w.buyer.client.mutation(api.deliveries.openDispute, { txId: w.id, reason: "access_revoked", description: "The seller took the domain back after I accepted." });
    expect((await getTx(t, w.id))!).toMatchObject({ status: "disputed" });
    expect((await settlementsOf(t, w.id)).map((r) => r.status)).toEqual(["cancelled"]);
  });

  it("holds block crediting until released", async () => {
    const t = setup();
    const w = await accepted(t);
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Buyer accepted delivery." });
    await w.admin.client.mutation(api.adminTransactions.hold, { txId: w.id, reason: "Checking a fraud report." });
    expect((await getTx(t, w.id))!).toMatchObject({ status: "on_hold", statusBeforeHold: "accepted" });
    await expectCode(w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id }), "ON_HOLD");
    await w.admin.client.mutation(api.adminTransactions.releaseHold, { txId: w.id, reason: "Report was unfounded." });
    expect((await getTx(t, w.id))!.status).toBe("accepted");
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect((await getTx(t, w.id))!.status).toBe("completed");
  });
});

describe("audit log, notes and kill switch", () => {
  it("every admin action in a full deal is in the audit log, with the admin and the IP", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE, note: "Seen on Tronscan" });
    await w.admin.client.mutation(api.adminTransactions.addNote, { txId: w.id, body: "Buyer called support." });
    await w.admin.client.mutation(api.adminTransactions.hold, { txId: w.id, reason: "Routine check." });
    await w.admin.client.mutation(api.adminTransactions.releaseHold, { txId: w.id, reason: "All fine." });
    await deliverAndAccept(t, w, w.id);
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Buyer accepted delivery." });
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });

    const { rows } = await w.admin.client.query(api.adminAudit.list, {});
    expect(rows.map((r) => r.action).reverse()).toEqual([
      "payment.confirm",
      "tx.note",
      "tx.hold",
      "tx.release_hold",
      "settlement.prepare",
      "settlement.credit",
    ]);
    expect(rows.every((r) => r.actor === "boss")).toBe(true);
    const filtered = await w.admin.client.query(api.adminAudit.list, { action: "settlement." });
    expect(filtered.rows).toHaveLength(2);
    const ranged = await w.admin.client.query(api.adminAudit.list, { from: Date.now() + HOUR });
    expect(ranged.rows).toHaveLength(0);

    const detail = await w.admin.client.query(api.adminTransactions.get, { id: w.id });
    expect(detail?.notes.map((n) => n.body)).toEqual(["Buyer called support."]);
    expect(detail?.settlements[0]).toMatchObject({ status: "paid", paidBy: "boss" });
  });

  it("maintenance freezes deal actions; pause stops new deals; both are audited", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    await w.admin.client.mutation(api.adminSettings.setKill, { key: "kill.maintenance", value: true, reason: "Wallet migration tonight." });
    expect(await w.buyer.client.query(api.platform.status, {})).toEqual({ pauseNewDeals: false, maintenance: true, banner: null });
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE }); // admins keep working
    await expectCode(
      w.seller.client.mutation(api.deliveries.markDelivered, { txId: w.id, method: "other", notes: "Done here.", attachmentIds: [] }),
      "MAINTENANCE",
    );
    await w.admin.client.mutation(api.adminSettings.setKill, { key: "kill.maintenance", value: false, reason: "Migration finished." });
    await w.admin.client.mutation(api.adminSettings.setKill, { key: "kill.pauseNewDeals", value: true, reason: "Fraud wave, pausing." });
    const draft = await w.seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, title: "another.com domain" });
    await expectCode(w.seller.client.mutation(api.transactions.send, { id: draft }), "PAUSED");
    // Deals in progress continue.
    await w.seller.client.mutation(api.deliveries.markDelivered, { txId: w.id, method: "other", notes: "Done here.", attachmentIds: [] });
    expect(await auditActions(t)).toEqual(expect.arrayContaining(["settings.kill.maintenance", "settings.kill.pauseNewDeals"]));
  });
});

describe("overview dashboard", () => {
  it("counts funded volume per day, fees on release, the pipeline and recent activity", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    let d = await w.admin.client.query(api.adminReports.dashboard, { days: 7, tzOffsetMinutes: 60 });
    expect(d.series).toHaveLength(7);
    expect(d.kpis.current).toMatchObject({ started: 1, fundedUsdCents: 0 });
    expect(d.pipeline.find((p) => p.status === "payment_submitted")?.count).toBe(1);

    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE });
    await deliverAndAccept(t, w, w.id);
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: "Buyer accepted delivery." });
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });

    d = await w.admin.client.query(api.adminReports.dashboard, { days: 7, tzOffsetMinutes: 60 });
    expect(d.kpis.current).toEqual({ started: 1, fundedUsdCents: 150_000, feesUsdCents: 7_500, settled: 1 });
    expect(d.kpis.previous).toEqual({ started: 0, fundedUsdCents: 0, feesUsdCents: 0, settled: 0 });
    expect(d.series.at(-1)).toMatchObject({ fundedUsdCents: 150_000, fundedCount: 1 });
    expect(d.kpis.heldUsdCents).toBe(0);
    expect(d.recent.map((r) => r.status)).toEqual(["completed"]);
    expect(d.activity[0]).toMatchObject({ type: "mark_released", actorType: "admin", actor: "boss" });
    expect(d.activity.some((a) => a.type === "quote")).toBe(false);
  });
});

describe("admin-only access", () => {
  const MODULES = { adminPayments, adminSettlements, adminTransactions, adminAudit, adminReports, adminSettings, adminDisputes, adminRisk, adminAlerts, adminUsers, adminPlatform, adminSupport, adminTeam, adminContent, adminWithdrawals };

  it("rejects ordinary users (even KYC-approved) from every admin function", async () => {
    const t = setup();
    const { buyer, seller } = await world(t);
    const id = await seller.client.mutation(api.transactions.saveDraft, baseDraft);
    const sid = await t.run((ctx) =>
      ctx.db.insert("settlements", { kind: "release", txId: id, assetKey: "USDT_TRON", amount: "1", destination: SELLER_WALLET, reason: "x", status: "pending", createdBy: seller.userId, createdAt: 0 }),
    );
    const { disputeId, riskId, watchId } = await t.run(async (ctx) => ({
      disputeId: await ctx.db.insert("disputes", { txId: id, openedBy: buyer.userId, reason: "other", description: "x", status: "open", openedAt: 0 }),
      riskId: await ctx.db.insert("riskEvents", { txId: id, rule: "shared_ip", severity: "high", resolved: false, at: 0 }),
      watchId: await ctx.db.insert("watchlist", { address: "Tx", note: "x", addedBy: seller.userId, at: 0 }),
    }));
    const { ticketId, contentId, adminRowId, inviteId } = await t.run(async (ctx) => ({
      ticketId: await ctx.db.insert("supportTickets", { email: "x@example.com", topic: "Paying", message: "help me please", status: "open", replies: [], createdAt: 0 }),
      contentId: await ctx.db.insert("contentItems", { kind: "faq", slug: "x", title: "x", body: "x", status: "draft", order: 0, helpfulYes: 0, helpfulNo: 0, updatedAt: 0 }),
      adminRowId: (await ctx.db.query("admins").first())!._id,
      inviteId: await ctx.db.insert("authTokens", { purpose: "admin_invite", email: "new@example.com", tokenHash: "h", attempts: 0, expiresAt: Date.now() + 1e6, createdAt: 0 }),
    }));
    const withdrawalId = await t.run(async (ctx) => {
      const walletId = await ctx.db.insert("payoutWallets", { userId: buyer.userId, assetKey: "USDT_TRON", address: BUYER_WALLET, label: "x", status: "active" });
      return await ctx.db.insert("withdrawals", { userId: buyer.userId, assetKey: "USDT_TRON", amount: "1", walletId, destination: BUYER_WALLET, status: "requested", flags: [], requestedAt: 0 });
    });
    const ARGS: Record<string, Record<string, unknown>> = {
      "adminPayments:queue": {},
      "adminPayments:confirm": { txId: id, amount: "1" },
      "adminPayments:notFound": { txId: id, reason: "reason here" },
      "adminPayments:confirmSwapDeposit": { txId: id, amount: "1" },
      "adminPayments:swapDepositNotFound": { txId: id, reason: "reason here" },
      "adminSettlements:queue": {},
      "adminSettlements:list": {},
      "adminSettlements:prepare": { txId: id, kind: "release", reason: "reason here" },
      "adminSettlements:cancelPrepared": { txId: id, reason: "reason here" },
      "adminSettlements:credit": { txId: id },
      "adminTransactions:list": {},
      "adminTransactions:get": { id },
      "adminTransactions:addNote": { txId: id, body: "note" },
      "adminTransactions:hold": { txId: id, reason: "reason here" },
      "adminTransactions:releaseHold": { txId: id, reason: "reason here" },
      "adminAudit:list": {},
      "adminAudit:actions": {},
      "adminReports:holdings": {},
      "adminReports:overview": {},
      "adminReports:dashboard": { days: 7, tzOffsetMinutes: 60 },
      "adminSettings:kill": {},
      "adminSettings:setKill": { key: "kill.maintenance", value: true, reason: "reason here" },
      "adminSettings:all": {},
      "adminSettings:update": { key: "timers.inviteDays", value: 5, reason: "reason here" },
      "adminDisputes:queue": {},
      "adminDisputes:get": { id: disputeId },
      "adminDisputes:requestInfo": { id: disputeId, from: "buyer", message: "please send more info" },
      "adminDisputes:message": { txId: id, body: "hello" },
      "adminDisputes:decide": { id: disputeId, outcome: "refund", publicReason: "reason here reason here", internalReason: "reason" },
      "adminRisk:events": { resolved: false },
      "adminRisk:resolve": { id: riskId, note: "reason here" },
      "adminRisk:watchlist": {},
      "adminRisk:addWatch": { address: BUYER_WALLET, note: "note" },
      "adminRisk:removeWatch": { id: watchId, reason: "reason here" },
      "adminUsers:list": {},
      "adminUsers:counts": {},
      "adminUsers:get": { id: buyer.userId },
      "adminUsers:setStatus": { id: buyer.userId, status: "suspended", reason: "reason here" },
      "adminUsers:signOutEverywhere": { id: buyer.userId, reason: "reason here" },
      "adminUsers:adjustBalance": { id: buyer.userId, assetKey: "USDT_TRON", direction: "add", amount: "1", reason: "reason here" },
      "adminPlatform:assets": {},
      "adminPlatform:updateAsset": { key: "USDT_TRON", enabled: false, reason: "reason here" },
      "adminPlatform:feeSchedules": {},
      "adminPlatform:checkPrice": { symbol: "BTC", tickers: { coinbase: "BTC-USD" } },
      "adminPlatform:createAsset": { key: "SOL", symbol: "SOL", name: "Solana", network: "Solana", decimals: 9, addressRegex: "^x$", txHashRegex: "^x$", explorerTxUrl: "https://x/{hash}", explorerAddressUrl: "https://x/{address}", memoRequired: false, tickers: { coinbase: "SOL-USD" }, minUsdCents: 100, maxUsdCents: 1000, reason: "reason here" },
      "adminPlatform:removalCheck": { key: "USDT_TRON" },
      "adminPlatform:removeAsset": { key: "USDT_TRON", reason: "reason here" },
      "adminPlatform:restoreAsset": { key: "USDT_TRON", reason: "reason here" },
      "adminPlatform:setPriceTickers": { key: "USDT_TRON", tickers: { coinbase: "USDT-USD" }, reason: "reason here" },
      "adminPlatform:publishFees": { bands: [{ fromUsdCents: 0, pctBps: 100, minFeeUsdCents: 0 }], reason: "reason here" },
      "adminPlatform:cancelScheduledFees": { effectiveFrom: Date.now() + 1e6, reason: "reason here" },
      "adminSupport:list": {},
      "adminSupport:counts": {},
      "adminSupport:get": { id: ticketId },
      "adminSupport:reply": { id: ticketId, body: "hello", status: "pending" },
      "adminSupport:setStatus": { id: ticketId, status: "closed" },
      "adminSupport:assign": { id: ticketId, toMe: true },
      "adminTeam:list": {},
      "adminTeam:invite": { email: "new2@example.com", reason: "reason here" },
      "adminTeam:revokeInvite": { id: inviteId },
      "adminTeam:setActive": { id: adminRowId, active: false, reason: "reason here" },
      "adminTeam:setIpAllowlist": { id: adminRowId, ips: [], reason: "reason here" },
      "adminTeam:linkAccount": { id: adminRowId, account: "bob", reason: "reason here" },
      "adminTeam:unlinkAccount": { id: adminRowId, userId: buyer.userId, reason: "reason here" },
      "adminContent:list": { kind: "faq" },
      "adminContent:get": { id: contentId },
      "adminContent:save": { kind: "faq", slug: "y", title: "Title", body: "Some body text", order: 0 },
      "adminContent:setPublished": { id: contentId, published: true },
      "adminContent:remove": { id: contentId, reason: "reason here" },
      "adminReports:monthly": { tzOffsetMinutes: 0 },
      "adminWithdrawals:list": {},
      "adminWithdrawals:counts": {},
      "adminWithdrawals:approve": { id: withdrawalId, txHash: hash("1") },
      "adminWithdrawals:reject": { id: withdrawalId, reason: "reason here" },
      "adminWithdrawals:adjustAmount": { id: withdrawalId, amount: "1", reason: "reason here" },
      "adminWithdrawals:setLimits": { key: "USDT_TRON", min: "10", reason: "reason here" },
      "adminAlerts:feed": {},
      "adminAlerts:markAllRead": {},
      "adminAlerts:settings": {},
      "adminAlerts:setSettings": { adminEmails: [], instantEmail: true, dailyDigest: true },
    };
    const anon = t;
    let checked = 0;
    for (const [mod, exports] of Object.entries(MODULES)) {
      for (const [name, fn] of Object.entries(exports)) {
        const f = fn as { isPublic?: boolean; isQuery?: boolean; isAction?: boolean };
        if (!f?.isPublic) continue;
        const key = `${mod}:${name}`;
        const args = ARGS[key];
        expect(args, `add ${key} to the admin-only test`).toBeDefined();
        for (const who of [buyer.client, anon]) {
          const call = f.isQuery
            ? who.query(makeFunctionReference<"query">(key), args as never)
            : f.isAction
              ? who.action(makeFunctionReference<"action">(key), args as never)
              : who.mutation(makeFunctionReference<"mutation">(key), args as never);
          await expectCode(call, "UNAUTHENTICATED");
        }
        checked++;
      }
    }
    expect(checked).toBe(Object.keys(ARGS).length);
    const unchanged = await t.run((ctx) => ctx.db.get(sid));
    expect(unchanged?.status).toBe("pending");
  });

  it("a suspended admin is refused", async () => {
    const t = setup();
    await world(t);
    const ex = await makeUser(t, { username: "exadmin", admin: true });
    await t.run(async (ctx) => {
      const a = await ctx.db.query("admins").withIndex("by_userId", (q) => q.eq("userId", ex.userId)).unique();
      await ctx.db.patch(a!._id, { active: false });
    });
    await expectCode(ex.client.query(api.adminPayments.queue, {}), "FORBIDDEN");
  });
});

describe("admin balance adjustments", () => {
  const available = (t: T, userId: Id<"users">) =>
    t.run(async (ctx) => (await ctx.db.query("balances").withIndex("by_user_asset", (q) => q.eq("userId", userId).eq("assetKey", "USDT_TRON")).unique())?.available ?? "0");

  it("adds and subtracts, never below zero, audited and hidden from the user", async () => {
    const t = setup();
    const w = await world(t);
    const id = w.buyer.userId;
    const adj = (direction: "add" | "subtract", amount: string) =>
      w.admin.client.mutation(api.adminUsers.adjustBalance, { id, assetKey: "USDT_TRON", direction, amount, reason: "Manual correction" });

    expect(await adj("add", "100.5")).toEqual({ available: "100.5" });
    expect(await available(t, id)).toBe("100500000");
    expect(await adj("subtract", "0.5")).toEqual({ available: "100" });
    await expectCode(adj("subtract", "100.01"), "INSUFFICIENT_BALANCE");
    await expectCode(adj("add", "0"), "INVALID_AMOUNT");
    await expectCode(adj("add", "1.1234567"), "INVALID_AMOUNT"); // USDT has 6 decimals
    await expectCode(w.admin.client.mutation(api.adminUsers.adjustBalance, { id, assetKey: "USDT_TRON", direction: "add", amount: "1", reason: "" }), "INVALID");

    expect(await auditActions(t)).toEqual(expect.arrayContaining(["balance.credit", "balance.debit"]));
    const detail = await w.admin.client.query(api.adminUsers.get, { id });
    expect(detail!.adjustments.map((a) => a.amount)).toEqual(["-0.5", "100.5"]);
    expect(detail!.balances.find((b) => b.assetKey === "USDT_TRON")).toMatchObject({ available: "100", hasFunds: true });

    // The user sees the new total, but no history entry and no notification about it.
    expect((await w.buyer.client.query(api.withdrawals.history, {})).credits).toEqual([]);
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.filter((n) => n.userId === id && /balance/i.test(n.title))).toEqual([]);
  });
});

describe("payment address set after a deal locked", () => {
  it("a deal that locked on the placeholder shows the asset's real address, and saving the address fills it in", async () => {
    const t = setup();
    const w = await world(t);
    const assetId = (await t.run((ctx) => ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", "USDT_TRON")).unique()))!._id;
    const id = (await w.seller.client.mutation(api.transactions.saveDraft, baseDraft)) as Id<"transactions">;
    await w.seller.client.mutation(api.transactions.send, { id });
    await w.buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
    // As if the deal locked while the asset still had no address.
    await t.run(async (ctx) => {
      await ctx.db.patch(id, { receivingAddress: "SET_IN_ADMIN" });
      await ctx.db.patch(assetId, { receivingAddress: "SET_IN_ADMIN" });
    });
    expect(await w.buyer.client.query(api.payments.info, { txId: id })).toMatchObject({ receivingAddress: "SET_IN_ADMIN", isTestAddress: true });

    const REAL = "T" + "d".repeat(33);
    await t.run((ctx) => ctx.db.patch(assetId, { receivingAddress: REAL }));
    expect(await w.buyer.client.query(api.payments.info, { txId: id })).toMatchObject({ receivingAddress: REAL, isTestAddress: false });

    await t.run((ctx) => ctx.db.patch(assetId, { receivingAddress: "SET_IN_ADMIN" }));
    await w.admin.client.mutation(api.adminPlatform.updateAsset, { key: "USDT_TRON", receivingAddress: COMPANY, reason: "Real wallet set" });
    expect((await getTx(t, id))!.receivingAddress).toBe(COMPANY);
    expect(await w.buyer.client.query(api.payments.info, { txId: id })).toMatchObject({ receivingAddress: COMPANY, asset: { hashPlaceholder: "64 hex characters" } });
  });
});
