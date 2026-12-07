/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFunctionReference } from "convex/server";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { applyTransition, TRANSITIONS } from "../../convex/lib/transitions";
import { expectCode, getTx, makeUser, setup, type T } from "./helpers";
import * as txMod from "../../convex/transactions";
import * as termsMod from "../../convex/terms";
import * as invitesMod from "../../convex/invites";
import * as paymentsMod from "../../convex/payments";
import * as deliveriesMod from "../../convex/deliveries";
import * as messagesMod from "../../convex/messages";
import * as attachmentsMod from "../../convex/attachments";
import * as walletsMod from "../../convex/wallets";
import * as disputesMod from "../../convex/disputes";
import * as receiptsMod from "../../convex/receipts";
import * as withdrawalsMod from "../../convex/withdrawals";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const COMPANY = "T" + "c".repeat(33);
const SELLER_WALLET = "T" + "a".repeat(33);
const BUYER_WALLET = "T" + "b".repeat(33);
const hash = (ch: string) => ch.repeat(64);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  delete process.env.DEV_ALLOW_PLACEHOLDER_ADDRESSES;
});
afterEach(() => vi.useRealTimers());

async function world(t: T, opts: { receivingAddress?: string } = {}) {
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
      receivingAddress: opts.receivingAddress ?? COMPANY,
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
  return { seller, buyer };
}

const baseDraft = {
  role: "seller" as const,
  title: "example.com domain",
  category: "domains" as const,
  description: "Transfer of the example.com domain with DNS.",
  priceUsdCents: 150_000,
  assetKey: "USDT_TRON",
  feePayer: "buyer" as const,
  deliveryWindowDays: 7,
  counterparty: "bob@example.com",
  myAddress: SELLER_WALLET,
};

function termsOf(d: typeof baseDraft) {
  const { title, category, description, priceUsdCents, assetKey, feePayer, deliveryWindowDays } = d;
  return { title, category, description, priceUsdCents, assetKey, feePayer, deliveryWindowDays };
}

type Party = Awaited<ReturnType<typeof makeUser>>;

/** Seller creates and sends; buyer claims the email invite. Returns the tx id. */
async function openDeal(t: T, seller: Party, buyer: Party, draft: Partial<typeof baseDraft> = {}) {
  const id = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, ...draft });
  const { inviteUrl } = await seller.client.mutation(api.transactions.send, { id });
  const token = inviteUrl.split("/").pop()!;
  expect((await buyer.client.query(api.invites.preview, { token })).state).toBe("open");
  await buyer.client.mutation(api.invites.claim, { token });
  return { id, token };
}

/** Admin payment confirmation arrives in M5; simulate it through the transition table. */
async function confirmPayment(t: T, id: Id<"transactions">) {
  await t.run(async (ctx) => {
    const tx = (await ctx.db.get(id))!;
    await applyTransition(ctx, tx, "payment_confirmed", { actor: "admin" }, {
      patch: { amountReceived: tx.quote!.amountDue, deliveryDeadline: Date.now() + tx.deliveryWindowDays * DAY },
    });
  });
}

describe("deal lifecycle", () => {
  it("runs end to end: draft → invite → counter → accept → pay → funded → deliver → accepted", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const { id } = await openDeal(t, seller, buyer);
    expect((await getTx(t, id))!.status).toBe("pending_acceptance");

    // Buyer counters with a lower price; it's now the seller's turn.
    await buyer.client.mutation(api.terms.counter, {
      txId: id,
      terms: { ...termsOf(baseDraft), priceUsdCents: 140_000 },
      message: "Would you take 1,400?",
      myAddress: BUYER_WALLET,
    });
    expect((await getTx(t, id))!.status).toBe("negotiating");
    await expectCode(buyer.client.mutation(api.terms.accept, { txId: id, version: 2 }), "NOT_YOUR_TURN");
    await expectCode(seller.client.mutation(api.terms.accept, { txId: id, version: 1 }), "TERMS_CHANGED");

    const view = await seller.client.query(api.transactions.get, { id });
    expect(view?.actions).toEqual(expect.arrayContaining(["accept_terms", "counter", "decline"]));
    expect(view?.currentVersion?.changes).toEqual(["price $1,500.00 → $1,400.00"]);

    await seller.client.mutation(api.terms.accept, { txId: id, version: 2 });
    let tx = (await getTx(t, id))!;
    expect(tx.status).toBe("awaiting_payment");
    expect(tx.receivingAddress).toBe(COMPANY);
    // Money model v3: no payout/refund address is locked; settlements credit in-app balances.
    expect(tx.sellerPayoutAddress).toBeUndefined();
    expect(tx.buyerRefundAddress).toBeUndefined();
    expect(Math.abs(tx.paymentDeadline! - (Date.now() + 72 * HOUR))).toBeLessThan(1000);
    expect(tx.buyerFeeUsdCents).toBe(3_500); // 2.5% of $1,400 (half the 5% fee)

    await expectCode(seller.client.mutation(api.payments.refreshQuote, { txId: id }), "FORBIDDEN");
    await buyer.client.mutation(api.payments.refreshQuote, { txId: id });
    tx = (await getTx(t, id))!;
    expect(tx.quote!.amountDue).toBe("1435000000"); // $1,400 + 2.5% = $1,435 at $1 / USDT, 6 decimals

    await expectCode(buyer.client.mutation(api.payments.submit, { txId: id, txHash: "nope" }), "INVALID_HASH");
    await buyer.client.mutation(api.payments.submit, { txId: id, txHash: hash("a") });
    expect((await getTx(t, id))!.status).toBe("payment_submitted");

    await expectCode(seller.client.mutation(api.deliveries.markDelivered, { txId: id, method: "domain_push", notes: "Pushed", attachmentIds: [] }), "INVALID_STATE");
    await confirmPayment(t, id);
    await expectCode(buyer.client.mutation(api.deliveries.markDelivered, { txId: id, method: "domain_push", notes: "Pushed", attachmentIds: [] }), "FORBIDDEN");
    await seller.client.mutation(api.deliveries.markDelivered, { txId: id, method: "domain_push", notes: "Pushed to your registrar account.", attachmentIds: [] });
    expect((await getTx(t, id))!.status).toBe("delivered");

    await buyer.client.mutation(api.deliveries.accept, { txId: id });
    expect((await getTx(t, id))!.status).toBe("accepted");

    const final = await buyer.client.query(api.transactions.get, { id });
    expect(final?.events.map((e) => e.type)).toEqual([
      "created",
      "send",
      "joined",
      "counter",
      "accept_terms",
      "quote",
      "submit_payment",
      "payment_confirmed",
      "deliver",
      "accept_delivery",
    ]);
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.filter((n) => n.userId === seller.userId).map((n) => n.type)).toEqual(
      expect.arrayContaining(["deal_joined", "counter_offer", "terms_accepted", "payment_submitted", "delivery_accepted"]),
    );
  });

  it("invites by username without a link, and refuses deals with yourself", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const self = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, counterparty: "@alice" });
    await expectCode(seller.client.mutation(api.transactions.send, { id: self }), "INVALID");
    const id = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, counterparty: "@bob" });
    await seller.client.mutation(api.transactions.send, { id });
    expect((await getTx(t, id))!.buyerId).toBe(buyer.userId);
    const bobView = await buyer.client.query(api.transactions.get, { id });
    expect(bobView?.actions).toContain("accept_terms");
    await buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
    expect((await getTx(t, id))!.status).toBe("awaiting_payment");
  });

  it("email invites can only be claimed by that email", async () => {
    const t = setup();
    const { seller } = await world(t);
    const mallory = await makeUser(t, { username: "mallory", kycStatus: "approved" });
    const id = await seller.client.mutation(api.transactions.saveDraft, baseDraft);
    const { inviteUrl } = await seller.client.mutation(api.transactions.send, { id });
    const token = inviteUrl.split("/").pop()!;
    await expectCode(mallory.client.mutation(api.invites.claim, { token }), "EMAIL_MISMATCH");
  });

  it("link-only invites can be claimed once, and the link stops working", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const carol = await makeUser(t, { username: "carol", kycStatus: "approved" });
    const { token } = await openDeal(t, seller, buyer, { counterparty: "" });
    await expectCode(carol.client.mutation(api.invites.claim, { token }), "INVALID_INVITE");
  });

  it("validates price limits and unusable assets; no payout address is needed any more", async () => {
    const t = setup();
    const { seller } = await world(t);
    // Money model v3: payouts go to in-app balances, so a deal locks no payout/refund address.
    const noAddress = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, myAddress: undefined });
    await seller.client.mutation(api.transactions.send, { id: noAddress });
    expect((await getTx(t, noAddress))!.sellerPayoutAddress).toBeUndefined();
    const cheap = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, priceUsdCents: 500 });
    await expectCode(seller.client.mutation(api.transactions.send, { id: cheap }), "INVALID");

    const t2 = setup();
    const w2 = await world(t2, { receivingAddress: "SET_IN_ADMIN" });
    const ph = await w2.seller.client.mutation(api.transactions.saveDraft, baseDraft);
    await expectCode(w2.seller.client.mutation(api.transactions.send, { id: ph }), "ASSET_UNAVAILABLE");
  });

  it("hides deals from non-parties and blocks their actions", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const eve = await makeUser(t, { username: "eve", kycStatus: "approved" });
    const { id } = await openDeal(t, seller, buyer);
    expect(await eve.client.query(api.transactions.get, { id })).toBeNull();
    await expectCode(eve.client.mutation(api.transactions.cancel, { id, reason: "because" }), "NOT_FOUND");
    await expectCode(eve.client.mutation(api.messages.send, { txId: id, body: "hi", attachmentIds: [] }), "NOT_FOUND");
  });

  it("refuses a payment hash that was already used", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const deals = [];
    for (let i = 0; i < 2; i++) {
      const { id } = await openDeal(t, seller, buyer);
      await buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
      await buyer.client.mutation(api.payments.refreshQuote, { txId: id });
      deals.push(id);
    }
    await buyer.client.mutation(api.payments.submit, { txId: deals[0]!, txHash: hash("b") });
    await expectCode(buyer.client.mutation(api.payments.submit, { txId: deals[1]!, txHash: hash("b") }), "HASH_USED");
  });

  it("refuses quotes on stale prices", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const { id } = await openDeal(t, seller, buyer);
    await buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
    vi.advanceTimersByTime(10 * 60_000);
    await expectCode(buyer.client.mutation(api.payments.refreshQuote, { txId: id }), "PRICE_STALE");
  });

  it("cancel before payment, dispute after funding, cancel after a missed delivery", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const a = await openDeal(t, seller, buyer);
    await buyer.client.mutation(api.transactions.cancel, { id: a.id, reason: "Changed my mind" });
    expect((await getTx(t, a.id))!.status).toBe("cancelled");

    const b = await openDeal(t, seller, buyer);
    await buyer.client.mutation(api.terms.accept, { txId: b.id, version: 1, myAddress: BUYER_WALLET });
    await buyer.client.mutation(api.payments.refreshQuote, { txId: b.id });
    await buyer.client.mutation(api.payments.submit, { txId: b.id, txHash: hash("c") });
    await expectCode(buyer.client.mutation(api.transactions.cancel, { id: b.id, reason: "too late" }), "INVALID_STATE");
    await confirmPayment(t, b.id);
    await expectCode(buyer.client.mutation(api.deliveries.requestCancel, { txId: b.id, reason: "slow" }), "TOO_EARLY");
    // Move the delivery deadline into the past (advancing the clock would expire the session).
    await t.run((ctx) => ctx.db.patch(b.id, { deliveryDeadline: Date.now() - 1 }));
    await buyer.client.mutation(api.deliveries.requestCancel, { txId: b.id, reason: "Never delivered" });
    expect((await getTx(t, b.id))!.refundDue).toBe(true);
    await buyer.client.mutation(api.deliveries.openDispute, {
      txId: b.id,
      reason: "not_received",
      description: "Nothing was delivered after eight days of waiting.",
    });
    expect((await getTx(t, b.id))!.status).toBe("disputed");
  });

  it("chat works once both parties are in, and stays private", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const { id } = await openDeal(t, seller, buyer);
    await buyer.client.mutation(api.messages.send, { txId: id, body: "Hi, is DNS included?", attachmentIds: [] });
    await buyer.client.mutation(api.messages.send, { txId: id, body: "And email?", attachmentIds: [] });
    const msgs = await seller.client.query(api.messages.list, { txId: id });
    expect(msgs.map((m) => [m.from, m.body])).toEqual([
      ["them", "Hi, is DNS included?"],
      ["them", "And email?"],
    ]);
    const chatNotes = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.type === "chat"));
    expect(chatNotes).toHaveLength(1); // one unread chat notification per deal
  });
});

describe("timers", () => {
  it("expires unanswered invites and unpaid deals, and reminds at 50% / 90%", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const invite = await openDeal(t, seller, buyer);
    const pay = await openDeal(t, seller, buyer);
    await buyer.client.mutation(api.terms.accept, { txId: pay.id, version: 1, myAddress: BUYER_WALLET });

    vi.advanceTimersByTime(37 * HOUR); // > 50% of 72 h
    await t.mutation(internal.timers.sweep, {});
    expect((await getTx(t, pay.id))!.flags).toContain("remind:payment:50");
    vi.advanceTimersByTime(30 * HOUR); // > 90%
    await t.mutation(internal.timers.sweep, {});
    await t.mutation(internal.timers.sweep, {});
    expect((await getTx(t, pay.id))!.flags).toEqual(["remind:payment:50", "remind:payment:90"]);

    vi.advanceTimersByTime(6 * HOUR); // past 72 h
    await t.mutation(internal.timers.sweep, {});
    expect((await getTx(t, pay.id))!.status).toBe("expired");

    vi.advanceTimersByTime(7 * DAY);
    await t.mutation(internal.timers.sweep, {});
    expect((await getTx(t, invite.id))!.status).toBe("expired");
  });
});

describe("transition table", () => {
  it("rejects actions from the wrong status", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const { id } = await openDeal(t, seller, buyer);
    const result = await t.run(async (ctx) => {
      try {
        await applyTransition(ctx, (await ctx.db.get(id))!, "mark_released", { actor: "admin" });
        return "ok";
      } catch (e) {
        return (e as { data?: { code?: string } }).data?.code;
      }
    });
    expect(result).toBe("INVALID_STATE");
  });

  it("only admins move money states", () => {
    for (const name of ["payment_confirmed", "mark_released", "mark_refunded", "release_hold"] as const) {
      expect(TRANSITIONS[name].actors).toEqual(["admin"]);
    }
    // Holds can also be placed automatically by a high-risk flag, never by a party.
    expect(TRANSITIONS.hold.actors).toEqual(["admin", "system"]);
  });
});

describe("KYC gate on every deal function", () => {
  const MODULES = {
    transactions: txMod,
    terms: termsMod,
    invites: invitesMod,
    payments: paymentsMod,
    deliveries: deliveriesMod,
    messages: messagesMod,
    attachments: attachmentsMod,
    wallets: walletsMod,
    disputes: disputesMod,
    receipts: receiptsMod,
    withdrawals: withdrawalsMod,
  };
  /** Deliberately open to signed-in users without KYC. */
  const EXEMPT = new Set(["invites:preview", "transactions:needsActionCount"]);

  it("rejects users without approved KYC from every public deal function", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const { id } = await openDeal(t, seller, buyer);
    const sid = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "text/plain" })));
    const fakeAtt = await t.run((ctx) =>
      ctx.db.insert("attachments", { txId: id, uploaderId: seller.userId, storageId: sid, fileName: "x", mime: "text/plain", size: 1, purpose: "chat", at: 0 }),
    );
    const walletId = await t.run((ctx) => ctx.db.insert("payoutWallets", { userId: seller.userId, assetKey: "USDT_TRON", address: SELLER_WALLET, label: "x", status: "active" }));
    const withdrawalId = await t.run((ctx) =>
      ctx.db.insert("withdrawals", { userId: seller.userId, assetKey: "USDT_TRON", amount: "1", walletId, destination: SELLER_WALLET, status: "requested", flags: [], requestedAt: 0 }),
    );
    const terms = termsOf(baseDraft);
    const ARGS: Record<string, Record<string, unknown>> = {
      "transactions:saveDraft": { role: "buyer" },
      "transactions:deleteDraft": { id },
      "transactions:send": { id },
      "transactions:regenerateInvite": { id },
      "transactions:cancel": { id, reason: "reason" },
      "transactions:get": { id },
      "transactions:list": { tab: "all" },
      "transactions:overview": {},
      "terms:counter": { txId: id, terms },
      "terms:accept": { txId: id, version: 1 },
      "terms:decline": { txId: id },
      "invites:claim": { token: "a".repeat(52) },
      "payments:info": { txId: id },
      "payments:refreshQuote": { txId: id },
      "payments:submit": { txId: id, txHash: hash("d") },
      "payments:submitTopup": { txId: id, txHash: hash("e") },
      "payments:submitSwapDeposit": { txId: id, txHash: hash("c") },
      "deliveries:markDelivered": { txId: id, method: "other", notes: "notes", attachmentIds: [] },
      "deliveries:accept": { txId: id },
      "deliveries:openDispute": { txId: id, reason: "other", description: "x" },
      "deliveries:requestCancel": { txId: id, reason: "x" },
      "messages:list": { txId: id },
      "messages:send": { txId: id, body: "x", attachmentIds: [] },
      "messages:markRead": { txId: id },
      "attachments:generateUploadUrl": { txId: id },
      "attachments:register": { txId: id, storageId: sid, fileName: "x", purpose: "chat" },
      "wallets:list": {},
      "wallets:add": { assetKey: "USDT_TRON", address: SELLER_WALLET, label: "x" },
      "wallets:remove": { id: walletId },
      "disputes:forTx": { txId: id },
      "disputes:addEvidence": { txId: id, text: "evidence", attachmentIds: [] },
      "disputes:mine": {},
      "receipts:forTx": { txId: id },
      "withdrawals:balances": {},
      "withdrawals:history": {},
      "withdrawals:request": { assetKey: "USDT_TRON", amount: "1", walletId },
      "withdrawals:cancel": { id: withdrawalId },
    };
    void fakeAtt;

    const checked: string[] = [];
    for (const kycStatus of ["none", "pending", "rejected"] as const) {
      const u = await makeUser(t, { username: `gate_${kycStatus}`, kycStatus });
      for (const [mod, exports] of Object.entries(MODULES)) {
        for (const [name, fn] of Object.entries(exports)) {
          const f = fn as { isPublic?: boolean; isQuery?: boolean; isMutation?: boolean };
          if (!f?.isPublic) continue;
          const key = `${mod}:${name}`;
          if (EXEMPT.has(key)) continue;
          const args = ARGS[key];
          expect(args, `add ${key} to the KYC gate test`).toBeDefined();
          const call = f.isQuery
            ? u.client.query(makeFunctionReference<"query">(key), args as never)
            : u.client.mutation(makeFunctionReference<"mutation">(key), args as never);
          await expectCode(call, "KYC_REQUIRED");
          if (kycStatus === "none") checked.push(key);
        }
      }
    }
    expect(checked.length).toBe(Object.keys(ARGS).length);
    // The badge query degrades to 0 instead of throwing.
    const u = await makeUser(t, { username: "gate_badge" });
    expect(await u.client.query(api.transactions.needsActionCount, {})).toBe(0);
  });
});
