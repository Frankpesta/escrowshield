/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { expectCode, getTx, setup, type T } from "./helpers";
import { baseDraft, DAY, hash, world } from "./fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const R = "reason given here";
const BTC_ESCROW = "bc1qescrowcompanyaddress000000000000000";

/** World with a second usable asset (BTC) for the seller's side of the swap. */
async function swapWorld(t: T) {
  const w = await world(t);
  await t.run(async (ctx) => {
    await ctx.db.insert("assets", {
      key: "BTC",
      symbol: "BTC",
      name: "Bitcoin",
      network: "Bitcoin",
      decimals: 8,
      coingeckoId: "bitcoin",
      enabled: true,
      receivingAddress: BTC_ESCROW,
      memoRequired: false,
      minUsdCents: 2_000,
      maxUsdCents: 10_000_000,
      explorerTxUrl: "https://mempool.space/tx/{hash}",
      explorerAddressUrl: "https://mempool.space/address/{address}",
      addressRegex: "^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$",
      txHashRegex: "^[a-fA-F0-9]{64}$",
      sortOrder: 1,
      updatedAt: Date.now(),
    });
    await ctx.db.insert("prices", { coingeckoId: "bitcoin", usd: "100000", updatedAt: Date.now() });
  });
  return w;
}

const SWAP = { assetKey: "BTC", assetSymbol: "BTC", network: "Bitcoin", amount: "0.015" };

/** Seller sells 0.015 BTC for $1,500 in USDT; the buyer has paid and it's confirmed (funded). */
async function fundedSwap(t: T) {
  const w = await swapWorld(t);
  const id = (await w.seller.client.mutation(api.transactions.saveDraft, {
    ...baseDraft,
    category: "crypto_swap",
    title: "0.015 BTC for USDT",
    description: "Seller deposits 0.015 BTC, buyer pays USDT.",
    swapDetails: SWAP,
  })) as Id<"transactions">;
  await w.seller.client.mutation(api.transactions.send, { id });
  await w.buyer.client.mutation(api.terms.accept, { txId: id, version: 1 });
  await w.buyer.client.mutation(api.payments.refreshQuote, { txId: id });
  await w.buyer.client.mutation(api.payments.submit, { txId: id, txHash: hash("a") });
  await w.admin.client.mutation(api.adminPayments.confirm, { txId: id, amount: "1537.5" });
  return { ...w, id };
}

const balance = (t: T, userId: Id<"users">, assetKey: string) =>
  t.run(async (ctx) => (await ctx.db.query("balances").withIndex("by_user_asset", (q) => q.eq("userId", userId).eq("assetKey", assetKey)).unique())?.available ?? "0");

describe("two-sided swaps", () => {
  it("terms need a real, different coin; the deposit is set up when terms lock", async () => {
    const t = setup();
    const w = await swapWorld(t);
    const bad = await w.seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, category: "crypto_swap", title: "Swap", description: "Seller deposits coins.", swapDetails: { ...SWAP, assetKey: "USDT_TRON", assetSymbol: "USDT", network: "Tron (TRC20)" } });
    await expectCode(w.seller.client.mutation(api.transactions.send, { id: bad }), "INVALID");
    const tooPrecise = await w.seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, category: "crypto_swap", title: "Swap", description: "Seller deposits coins.", swapDetails: { ...SWAP, amount: "0.000000001" } });
    await expectCode(w.seller.client.mutation(api.transactions.send, { id: tooPrecise }), "INVALID");

  });

  it("buyer pays → seller deposits → admin confirms both → release swaps both sides into the balances", async () => {
    const t = setup();
    const w = await fundedSwap(t);
    let tx = (await getTx(t, w.id))!;
    expect(tx.status).toBe("funded");
    expect(tx.sellerDeposit).toMatchObject({ assetKey: "BTC", receivingAddress: BTC_ESCROW, amountDue: "1500000", received: "0" });

    // Only the seller sees the escrow address for the swap coin.
    expect((await w.seller.client.query(api.payments.info, { txId: w.id })).sellerDeposit).toMatchObject({ receivingAddress: BTC_ESCROW, amountDue: "0.015", canSubmit: true });
    expect((await w.buyer.client.query(api.payments.info, { txId: w.id })).sellerDeposit).toMatchObject({ receivingAddress: null, canSubmit: false });

    // The old "send straight to the buyer" delivery is refused.
    await expectCode(w.seller.client.mutation(api.deliveries.markDelivered, { txId: w.id, method: "crypto_sent", notes: "Sent the coins.", txHash: hash("9"), attachmentIds: [] }), "INVALID");
    await expectCode(w.buyer.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("b") }), "FORBIDDEN");
    await expectCode(w.seller.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("a") }), "HASH_USED");

    // A short deposit, then a top-up.
    await w.seller.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("b") });
    await expectCode(w.seller.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("c") }), "INVALID_STATE");
    const q = await w.admin.client.query(api.adminPayments.queue, {});
    expect(q.swapDeposits.map((d) => [d.ref, d.amountDue, d.asset.symbol])).toEqual([[tx.ref, "0.015", "BTC"]]);
    expect(await w.admin.client.mutation(api.adminPayments.confirmSwapDeposit, { txId: w.id, amount: "0.01" })).toEqual({ complete: false });
    expect((await getTx(t, w.id))!.status).toBe("funded");
    await w.seller.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("c") });
    expect(await w.admin.client.mutation(api.adminPayments.confirmSwapDeposit, { txId: w.id, amount: "0.005" })).toEqual({ complete: true });
    tx = (await getTx(t, w.id))!;
    expect(tx.status).toBe("accepted");

    // Both sides' money is in escrow: the holdings show each coin.
    const holdings = await w.admin.client.query(api.adminReports.holdings, {});
    expect(holdings.find((h) => h.assetKey === "BTC")).toMatchObject({ totalIn: "0.015", heldForDeals: "0.015", mismatch: false });

    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: R });
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect((await getTx(t, w.id))!.status).toBe("completed");
    expect(await balance(t, w.seller.userId, "USDT_TRON")).toBe("1462500000"); // $1,500 − 2.5%
    expect(await balance(t, w.buyer.userId, "BTC")).toBe("1500000"); // 0.015 BTC
    expect(await balance(t, w.seller.userId, "BTC")).toBe("0");
    const after = await w.admin.client.query(api.adminReports.holdings, {});
    expect(after.find((h) => h.assetKey === "BTC")).toMatchObject({ heldForDeals: "0", heldInBalances: "0.015", mismatch: false });
  });

  it("a deposit that isn't found can be reported again", async () => {
    const t = setup();
    const w = await fundedSwap(t);
    await w.seller.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("b") });
    await w.admin.client.mutation(api.adminPayments.swapDepositNotFound, { txId: w.id, reason: R });
    expect((await getTx(t, w.id))!.sellerDeposit?.pendingTxHash).toBeUndefined();
    await w.seller.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("b") });
  });

  it("refund returns each deposit to the side that made it; a swap can't be split once the coins are in", async () => {
    const t = setup();
    const w = await fundedSwap(t);
    await w.seller.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("b") });
    await w.admin.client.mutation(api.adminPayments.confirmSwapDeposit, { txId: w.id, amount: "0.015" });
    await w.buyer.client.mutation(api.deliveries.openDispute, { txId: w.id, reason: "other", description: "The seller says they want to back out of the swap." });
    await expectCode(w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "split", sellerPercent: 50, reason: R }), "INVALID");
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "refund", reason: R });
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect((await getTx(t, w.id))!.status).toBe("refunded");
    expect(await balance(t, w.buyer.userId, "USDT_TRON")).toBe("1537500000");
    expect(await balance(t, w.seller.userId, "BTC")).toBe("1500000");
  });

  it("if the seller never deposits, the buyer cancels after the window and is refunded", async () => {
    const t = setup();
    const w = await fundedSwap(t);
    // The seller's delivery window has ended.
    await t.run((ctx) => ctx.db.patch(w.id, { deliveryDeadline: Date.now() - DAY }));
    const { makeUser } = await import("./helpers");
    await w.buyer.client.mutation(api.deliveries.requestCancel, { txId: w.id, reason: "The seller never deposited." });
    await expectCode(w.seller.client.mutation(api.payments.submitSwapDeposit, { txId: w.id, txHash: hash("b") }), "CANCELLED_BY_BUYER");
    const admin2 = await makeUser(t, { username: "boss2", admin: true });
    await expectCode(admin2.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: R }), "INVALID_STATE");
    await admin2.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "refund", reason: R });
    await admin2.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect(await balance(t, w.buyer.userId, "USDT_TRON")).toBe("1537500000");
  });
});
