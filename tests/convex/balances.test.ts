/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { expectCode, makeUser, setup, type T } from "./helpers";
import { deliverAndAccept, hash, reportedPayment, SELLER_WALLET } from "./fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T12:00:00Z"));
  delete process.env.RESEND_API_KEY;
});
afterEach(() => vi.useRealTimers());

const R = "reason given here";
const DUE = "1537.5";

/** A completed deal: the seller has 1462.5 USDT in their balance and a saved wallet. */
async function sellerWithBalance(t: T) {
  const w = await reportedPayment(t);
  await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE });
  await deliverAndAccept(t, w, w.id);
  await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: R });
  await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
  const walletId = (await w.seller.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: SELLER_WALLET, label: "Ledger" })) as Id<"payoutWallets">;
  return { ...w, walletId };
}

const ledgerSum = (t: T, userId: Id<"users">) =>
  t.run(async (ctx) => (await ctx.db.query("balanceEntries").withIndex("by_user_at", (q) => q.eq("userId", userId)).collect()).reduce((s, e) => s + BigInt(e.amount), 0n).toString());

describe("balances", () => {
  it("shows the credited balance with a live USD value", async () => {
    const t = setup();
    const w = await sellerWithBalance(t);
    const [b] = await w.seller.client.query(api.withdrawals.balances, {});
    expect(b).toMatchObject({ assetKey: "USDT_TRON", available: "1462.5", pending: "0", availableUsdCents: 146_250 });
    expect(b!.wallets.map((x) => x.label)).toEqual(["Ledger"]);
    // The USD value follows the market.
    await t.run(async (ctx) => {
      const p = await ctx.db.query("prices").first();
      await ctx.db.patch(p!._id, { usd: "0.9", updatedAt: Date.now() });
    });
    expect((await w.seller.client.query(api.withdrawals.balances, {}))[0]!.availableUsdCents).toBe(131_625);
    const h = await w.seller.client.query(api.withdrawals.history, {});
    expect(h.credits[0]).toMatchObject({ kind: "deal_payout", amount: "1462.5" });
  });
});

describe("withdrawals", () => {
  it("request → approve: the amount is held, then sent with the network fee deducted, and leaves the holdings", async () => {
    const t = setup();
    const w = await sellerWithBalance(t);
    await expectCode(w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "2000", walletId: w.walletId }), "INSUFFICIENT_BALANCE");
    const id = await w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "1000", walletId: w.walletId });
    expect((await w.seller.client.query(api.withdrawals.balances, {}))[0]).toMatchObject({ available: "462.5", pending: "1000" });

    const [row] = await w.admin.client.query(api.adminWithdrawals.list, {});
    expect(row).toMatchObject({ amount: "1000", destination: SELLER_WALLET, user: { username: "alice" }, usdCents: 100_000 });
    await expectCode(w.admin.client.mutation(api.adminWithdrawals.approve, { id, txHash: "nope" }), "INVALID_HASH");
    await expectCode(w.admin.client.mutation(api.adminWithdrawals.approve, { id, txHash: hash("a") }), "HASH_USED"); // the buyer's payment
    await w.admin.client.mutation(api.adminWithdrawals.approve, { id, txHash: hash("d"), networkFee: "1" });
    await expectCode(w.admin.client.mutation(api.adminWithdrawals.approve, { id, txHash: hash("e") }), "INVALID_STATE");

    expect((await w.seller.client.query(api.withdrawals.balances, {}))[0]).toMatchObject({ available: "462.5", pending: "0" });
    const hist = await w.seller.client.query(api.withdrawals.history, {});
    expect(hist.withdrawals[0]).toMatchObject({ status: "paid", amount: "1000", received: "999", networkFee: "1", txHash: hash("d") });
    const [h] = await w.admin.client.query(api.adminReports.holdings, {});
    expect(h).toMatchObject({ totalOut: "1000", heldInBalances: "462.5", retained: "75", mismatch: false });
    // The balance always equals the sum of its ledger entries.
    expect(await ledgerSum(t, w.seller.userId)).toBe("462500000");
  });

  it("reject and cancel return the amount to the balance", async () => {
    const t = setup();
    const w = await sellerWithBalance(t);
    const a = await w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "100", walletId: w.walletId });
    await w.admin.client.mutation(api.adminWithdrawals.reject, { id: a, reason: R });
    const b = await w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "200", walletId: w.walletId });
    await w.seller.client.mutation(api.withdrawals.cancel, { id: b });
    await expectCode(w.seller.client.mutation(api.withdrawals.cancel, { id: b }), "INVALID_STATE");
    expect((await w.seller.client.query(api.withdrawals.balances, {}))[0]).toMatchObject({ available: "1462.5", pending: "0" });
    expect((await w.seller.client.query(api.withdrawals.history, {})).withdrawals.map((x) => x.status)).toEqual(["cancelled", "rejected"]);
  });

  it("enforces the admin-set minimum and maximum", async () => {
    const t = setup();
    const w = await sellerWithBalance(t);
    await expectCode(w.admin.client.mutation(api.adminWithdrawals.setLimits, { key: "USDT_TRON", min: "500", max: "100", reason: R }), "INVALID");
    await w.admin.client.mutation(api.adminWithdrawals.setLimits, { key: "USDT_TRON", min: "50", max: "500", reason: R });
    await expectCode(w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "10", walletId: w.walletId }), "BELOW_MIN");
    await expectCode(w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "600", walletId: w.walletId }), "ABOVE_MAX");
    await w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "500", walletId: w.walletId });
    expect((await w.seller.client.query(api.withdrawals.balances, {}))[0]!.limits).toEqual({ min: "50", max: "500" });
  });

  it("only to your own saved wallet for that asset; admins can't approve their own; watchlist flags", async () => {
    const t = setup();
    const w = await sellerWithBalance(t);
    const eve = await makeUser(t, { username: "eve", kycStatus: "approved" });
    const eveWallet = (await eve.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: "T" + "e".repeat(33), label: "Eve" })) as Id<"payoutWallets">;
    await expectCode(w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "10", walletId: eveWallet }), "INVALID");
    await expectCode(eve.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "10", walletId: eveWallet }), "INSUFFICIENT_BALANCE");

    await w.admin.client.mutation(api.adminRisk.addWatch, { address: SELLER_WALLET, note: "Reported" });
    const id = await w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "10", walletId: w.walletId });
    expect((await w.admin.client.query(api.adminWithdrawals.list, {}))[0]!.flags).toEqual(["watchlist_address"]);

    const row = await t.run(async (ctx) => (await ctx.db.query("admins").withIndex("by_userId", (q) => q.eq("userId", w.admin.userId)).unique())!);
    await t.run((ctx) => ctx.db.patch(row._id, { linkedUserIds: [w.seller.userId] }));
    await expectCode(w.admin.client.mutation(api.adminWithdrawals.approve, { id, txHash: hash("d") }), "OWN_ACCOUNT");
  });

  it("an admin can lower or raise a pending withdrawal; the balance follows and the ledger stays consistent", async () => {
    const t = setup();
    const w = await sellerWithBalance(t);
    const id = await w.seller.client.mutation(api.withdrawals.request, { assetKey: "USDT_TRON", amount: "1000", walletId: w.walletId });
    // Lower: 400 goes back to available.
    // No reason needed.
    await w.admin.client.mutation(api.adminWithdrawals.adjustAmount, { id, amount: "600" });
    expect((await w.seller.client.query(api.withdrawals.balances, {}))[0]).toMatchObject({ available: "862.5", pending: "600" });
    // Raise beyond what's available: refused.
    await expectCode(w.admin.client.mutation(api.adminWithdrawals.adjustAmount, { id, amount: "1500", reason: R }), "INSUFFICIENT_BALANCE");
    // Raise within it.
    await w.admin.client.mutation(api.adminWithdrawals.adjustAmount, { id, amount: "1462.5", reason: R });
    expect((await w.seller.client.query(api.withdrawals.balances, {}))[0]).toMatchObject({ available: "0", pending: "1462.5" });
    const [row] = await w.admin.client.query(api.adminWithdrawals.list, {});
    expect(row).toMatchObject({ amount: "1462.5", requestedAmount: "1000" });
    expect(await ledgerSum(t, w.seller.userId)).toBe("0");

    await w.admin.client.mutation(api.adminWithdrawals.approve, { id, txHash: hash("d") });
    await expectCode(w.admin.client.mutation(api.adminWithdrawals.adjustAmount, { id, amount: "1", reason: R }), "INVALID_STATE");
    const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(log.filter((l) => l.action === "withdrawal.adjust_amount")).toHaveLength(2);
  });

  it("an account with a balance can't be closed", async () => {
    const t = setup();
    const w = await sellerWithBalance(t);
    expect(await w.seller.client.query(api.account.closeCheck, {})).toMatchObject({ canClose: false, hasBalance: true });
    await expectCode(w.seller.client.mutation(api.account.close, { confirm: "alice" }), "HAS_BALANCE");
  });
});
