/// <reference types="vite/client" />
import { expect } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { makeUser, type T } from "./helpers";

/** Shared deal fixtures: one USDT (Tron) asset at $1, a 3.25% fee tier, two KYC'd users. */

export const COMPANY = "T" + "c".repeat(33);
export const SELLER_WALLET = "T" + "a".repeat(33);
export const BUYER_WALLET = "T" + "b".repeat(33);
export const hash = (ch: string) => ch.repeat(64);
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export type Party = Awaited<ReturnType<typeof makeUser>>;

export async function world(t: T) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("assets", {
      key: "USDT_TRON",
      symbol: "USDT",
      name: "Tether",
      network: "Tron (TRC20)",
      decimals: 6,
      coingeckoId: "tether",
      enabled: true,
      receivingAddress: COMPANY,
      memoRequired: false,
      minUsdCents: 2_000,
      maxUsdCents: 10_000_000,
      explorerTxUrl: "https://tronscan.org/#/transaction/{hash}",
      explorerAddressUrl: "https://tronscan.org/#/address/{address}",
      addressRegex: "^T[1-9A-HJ-NP-Za-km-z]{33}$",
      sortOrder: 0,
      updatedAt: now,
    });
    await ctx.db.insert("feeTiers", { fromUsdCents: 0, pctBps: 500, minFeeUsdCents: 0, effectiveFrom: 0 });
    await ctx.db.insert("prices", { coingeckoId: "tether", usd: "1", updatedAt: now });
  });
  const seller = await makeUser(t, { username: "alice", kycStatus: "approved" });
  const buyer = await makeUser(t, { username: "bob", kycStatus: "approved" });
  const admin = await makeUser(t, { username: "boss", admin: true });
  return { seller, buyer, admin };
}

export const baseDraft = {
  role: "seller" as const,
  title: "example.com domain",
  category: "domains" as const,
  description: "Transfer of the example.com domain with DNS.",
  priceUsdCents: 150_000,
  assetKey: "USDT_TRON",
  feePayer: "buyer" as const,
  deliveryWindowDays: 7,
  counterparty: "@bob",
  myAddress: SELLER_WALLET,
};

/**
 * Seller invites bob by username, bob accepts with his refund wallet, gets a quote and
 * reports payment with hash "a…a". At $1/USDT the buyer owes $1,500 + 2.5% (half the 5% fee) = 1537.5 USDT.
 */
export async function reportedPayment(t: T, draft: Partial<typeof baseDraft> = {}) {
  const w = await world(t);
  const id = (await w.seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, ...draft })) as Id<"transactions">;
  await w.seller.client.mutation(api.transactions.send, { id });
  await w.buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
  await w.buyer.client.mutation(api.payments.refreshQuote, { txId: id });
  await w.buyer.client.mutation(api.payments.submit, { txId: id, txHash: hash("a") });
  const tx = await t.run((ctx) => ctx.db.get(id));
  expect(tx?.status).toBe("payment_submitted");
  return { ...w, id };
}

export async function deliverAndAccept(t: T, w: { seller: Party; buyer: Party }, id: Id<"transactions">, accept = true) {
  await w.seller.client.mutation(api.deliveries.markDelivered, { txId: id, method: "domain_push", notes: "Pushed to your registrar account.", attachmentIds: [] });
  if (accept) await w.buyer.client.mutation(api.deliveries.accept, { txId: id });
}
