/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { checkCancellations } from "../../convex/lib/risk";
import { expectCode, getTx, makeUser, setup, type T } from "./helpers";
import { baseDraft, BUYER_WALLET, DAY, deliverAndAccept, hash, HOUR, reportedPayment, SELLER_WALLET, world, type Party } from "./fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const DUE = "1537.5";
const risks = (t: T, txId?: Id<"transactions">) =>
  t.run(async (ctx) => (await ctx.db.query("riskEvents").collect()).filter((r) => !txId || r.txId === txId));

/** Seller creates and sends to @bob; returns the draft id (terms not yet accepted). */
async function sentDeal(seller: Party, draft: Partial<typeof baseDraft> = {}) {
  const id = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, ...draft });
  await seller.client.mutation(api.transactions.send, { id });
  return id;
}

describe("no account limits", () => {
  it("a newly verified user can send and accept deals of any size, any number of times", async () => {
    const t = setup();
    const { seller } = await world(t);
    const carol = await makeUser(t, { username: "carol", kycStatus: "approved", tier: 1 });
    // Well above the old Tier 1 caps ($1,000 per deal, $2,000 held, $5,000 a month).
    for (let i = 0; i < 3; i++) {
      const id = await sentDeal(seller, { counterparty: "@carol", priceUsdCents: 2_500_000, title: `big domain ${i}` });
      await carol.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
      expect((await getTx(t, id))!.status).toBe("awaiting_payment");
    }
    const own = await carol.client.mutation(api.transactions.saveDraft, { ...baseDraft, priceUsdCents: 5_000_000, counterparty: "@alice" });
    await carol.client.mutation(api.transactions.send, { id: own });
  });
});

describe("payout wallets", () => {
  it("validates per chain, rejects duplicates and the company address, and removes softly", async () => {
    const t = setup();
    const { seller } = await world(t);
    await expectCode(seller.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: "0x1234", label: "Main" }), "INVALID_ADDRESS");
    await expectCode(seller.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: "T" + "c".repeat(33), label: "Main" }), "INVALID_ADDRESS");
    await expectCode(seller.client.mutation(api.wallets.add, { assetKey: "NOPE", address: SELLER_WALLET, label: "Main" }), "INVALID");
    const id = await seller.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: SELLER_WALLET, label: "Main wallet" });
    await expectCode(seller.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: SELLER_WALLET, label: "Again" }), "DUPLICATE");
    expect((await seller.client.query(api.wallets.list, {})).map((w) => w.label)).toEqual(["Main wallet"]);
    await seller.client.mutation(api.wallets.remove, { id });
    expect(await seller.client.query(api.wallets.list, {})).toEqual([]);
    await expectCode(seller.client.mutation(api.wallets.remove, { id }), "NOT_FOUND");
  });

  it("requires a memo where the network needs one", async () => {
    const t = setup();
    const { seller } = await world(t);
    await t.run(async (ctx) => {
      const a = await ctx.db.query("assets").first();
      await ctx.db.patch(a!._id, { memoRequired: true });
    });
    await expectCode(seller.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: SELLER_WALLET, label: "Exchange" }), "INVALID_ADDRESS");
    await seller.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: SELLER_WALLET, memo: "12345", label: "Exchange" });
  });
});

describe("risk rules", () => {
  it("shared wallet → high flag at lock → automatic hold once funded; the hold stays until the flag is cleared", async () => {
    const t = setup();
    const { seller, buyer, admin } = await world(t);
    // Both sides have saved the same payout wallet.
    await seller.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: SELLER_WALLET, label: "Mine" });
    await buyer.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: SELLER_WALLET, label: "Also mine" });
    const id = await sentDeal(seller);
    await buyer.client.mutation(api.terms.accept, { txId: id, version: 1 });
    expect((await risks(t, id)).map((r) => [r.rule, r.severity])).toEqual([["shared_address", "high"]]);
    expect((await getTx(t, id))!.flags).toContain("risk:shared_address");

    await buyer.client.mutation(api.payments.refreshQuote, { txId: id });
    await buyer.client.mutation(api.payments.submit, { txId: id, txHash: hash("a") });
    await admin.client.mutation(api.adminPayments.confirm, { txId: id, amount: DUE });
    expect((await getTx(t, id))!).toMatchObject({ status: "on_hold", statusBeforeHold: "funded" });

    await expectCode(admin.client.mutation(api.adminTransactions.releaseHold, { txId: id, reason: "Looks fine to me" }), "RISK_OPEN");
    const [flag] = await admin.client.query(api.adminRisk.events, { resolved: false });
    await admin.client.mutation(api.adminRisk.resolve, { id: flag!.id, note: "Same person confirmed it's a family wallet." });
    await admin.client.mutation(api.adminTransactions.releaseHold, { txId: id, reason: "Flag reviewed and cleared." });
    expect((await getTx(t, id))!.status).toBe("funded");
    expect((await getTx(t, id))!.flags).not.toContain("risk:shared_address");
  });

  it("shared public sign-in IP or device flags self-dealing; private IPs are ignored", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    await t.run(async (ctx) => {
      for (const u of [seller, buyer]) {
        await ctx.db.insert("sessionsLog", { userId: u.userId, event: "login", ip: "10.0.0.5", deviceId: `dev-${u.userId}`, at: Date.now() });
      }
    });
    const a = await sentDeal(seller);
    await buyer.client.mutation(api.terms.accept, { txId: a, version: 1, myAddress: BUYER_WALLET });
    expect(await risks(t, a)).toEqual([]);

    await t.run(async (ctx) => {
      for (const u of [seller, buyer]) await ctx.db.insert("sessionsLog", { userId: u.userId, event: "login", ip: "203.0.113.7", deviceId: "same-laptop", at: Date.now() });
    });
    const b = await sentDeal(seller, { title: "second domain" });
    await buyer.client.mutation(api.terms.accept, { txId: b, version: 1, myAddress: BUYER_WALLET });
    expect((await risks(t, b)).map((r) => r.rule).sort()).toEqual(["shared_device", "shared_ip"]);
  });

  it("saving a watchlisted wallet flags the user", async () => {
    const t = setup();
    const { buyer, admin } = await world(t);
    await admin.client.mutation(api.adminRisk.addWatch, { address: BUYER_WALLET, note: "Linked to a reported scam" });
    await expectCode(admin.client.mutation(api.adminRisk.addWatch, { address: BUYER_WALLET, note: "Twice" }), "DUPLICATE");
    await buyer.client.mutation(api.wallets.add, { assetKey: "USDT_TRON", address: BUYER_WALLET, label: "Mine" });
    const all = await risks(t);
    expect(all.filter((r) => r.rule === "watchlist_address").map((r) => (r.txId ? "deal" : "user"))).toEqual(["user"]);
  });

  it("a new account with a deal over $5,000 gets a medium flag", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const id = await sentDeal(seller, { priceUsdCents: 600_000 }); // $6,000
    await buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
    const r = await risks(t, id);
    expect(r.filter((x) => x.rule === "new_account_large_deal").map((x) => x.severity)).toEqual(["medium", "medium"]);
  });

  it("more than 3 cancellations after funding in 30 days flags the user", async () => {
    const t = setup();
    const { seller } = await world(t);
    const ids = await t.run(async (ctx) => {
      const out: Id<"transactions">[] = [];
      for (let i = 0; i < 4; i++) {
        out.push(
          await ctx.db.insert("transactions", {
            ref: `ES-C${i}`, status: "funded", title: "x", category: "domains", description: "x", creatorId: seller.userId, creatorRole: "seller", sellerId: seller.userId,
            priceUsdCents: 10_000, assetKey: "USDT_TRON", feePayer: "buyer", feeUsdCents: 0, buyerFeeUsdCents: 0, sellerFeeUsdCents: 0, currentTermsVersion: 1,
            deliveryWindowDays: 1, refundDue: true, flags: [], updatedAt: 0, cancelRequest: { by: seller.userId, at: Date.now(), reason: "late" },
          }),
        );
      }
      return out;
    });
    await t.run(async (ctx) => checkCancellations(ctx, (await ctx.db.get(ids[3]!))!));
    expect((await risks(t)).map((r) => [r.rule, r.severity, r.userId])).toEqual([["repeated_cancellations", "medium", seller.userId]]);
  });

  it("overpayment above tolerance and repeated deposits get low flags", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: "1000" });
    await w.buyer.client.mutation(api.payments.submitTopup, { txId: w.id, txHash: hash("b") });
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: "600" });
    expect((await risks(t, w.id)).map((r) => [r.rule, r.severity]).sort()).toEqual([
      ["overpayment", "low"],
      ["partial_deposits", "low"],
    ]);
    expect((await getTx(t, w.id))!.status).toBe("funded"); // low flags never hold
  });
});

describe("disputes", () => {
  async function disputed(t: T) {
    const w = await reportedPayment(t);
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE });
    await deliverAndAccept(t, w, w.id, false);
    await w.buyer.client.mutation(api.deliveries.openDispute, { txId: w.id, reason: "not_as_described", description: "The domain's DNS records were missing on transfer." });
    const [q] = await w.admin.client.query(api.adminDisputes.queue, {});
    return { ...w, disputeId: q!.id };
  }

  it("request info → the side responds → decide split → both paid → resolved, no one 'lost'", async () => {
    const t = setup();
    const w = await disputed(t);
    expect(await w.buyer.client.query(api.disputes.forTx, { txId: w.id })).toMatchObject({ status: "under_review", openedByMe: true });

    await expectCode(w.admin.client.mutation(api.adminDisputes.requestInfo, { id: w.disputeId, from: "seller", message: "Send a screenshot of the DNS zone.", hours: 2 }), "INVALID");
    await w.admin.client.mutation(api.adminDisputes.requestInfo, { id: w.disputeId, from: "seller", message: "Send a screenshot of the DNS zone at transfer time.", hours: 48 });
    const sellerView = await w.seller.client.query(api.disputes.forTx, { txId: w.id });
    expect(sellerView).toMatchObject({ status: "your_turn", statusLabel: "Awaiting your response" });
    expect(Math.abs(sellerView!.responseDeadline! - (Date.now() + 48 * HOUR))).toBeLessThan(1000);
    expect((await w.buyer.client.query(api.disputes.forTx, { txId: w.id }))?.status).toBe("their_turn");

    await expectCode(w.seller.client.mutation(api.disputes.addEvidence, { txId: w.id, text: "no", attachmentIds: [] }), "INVALID");
    await w.seller.client.mutation(api.disputes.addEvidence, { txId: w.id, text: "Here is the zone file export from the registrar.", attachmentIds: [] });
    expect((await w.seller.client.query(api.disputes.forTx, { txId: w.id }))?.status).toBe("under_review");

    await w.admin.client.mutation(api.adminDisputes.message, { txId: w.id, body: "Thanks both, we're reviewing." });
    expect((await w.buyer.client.query(api.messages.list, { txId: w.id })).at(-1)).toMatchObject({ from: "admin" });

    const detail = await w.admin.client.query(api.adminDisputes.get, { id: w.disputeId });
    expect(detail?.evidence.map((e) => e.side)).toEqual(["admin", "seller"]);
    expect(detail?.canDecide).toBe(true);

    await expectCode(
      w.admin.client.mutation(api.adminDisputes.decide, { id: w.disputeId, outcome: "split", sellerPercent: 70, publicReason: "Too short", internalReason: "x" }),
      "INVALID",
    );
    const { settlementIds } = await w.admin.client.mutation(api.adminDisputes.decide, {
      id: w.disputeId,
      outcome: "split",
      sellerPercent: 70,
      publicReason: "The domain transferred, but DNS was incomplete. The seller receives 70%.",
      internalReason: "Partial delivery.",
    });
    const buyerView = await w.buyer.client.query(api.disputes.forTx, { txId: w.id });
    expect(buyerView).toMatchObject({ status: "deciding", outcome: "split", canAddEvidence: false });
    expect(buyerView?.publicReason).toContain("70%");
    await expectCode(w.buyer.client.mutation(api.disputes.addEvidence, { txId: w.id, text: "One more thing to add.", attachmentIds: [] }), "INVALID_STATE");

    expect(settlementIds).toHaveLength(2);
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect(await w.buyer.client.query(api.disputes.mine, {})).toMatchObject([{ status: "resolved", outcome: "split" }]);
    const users = await t.run((ctx) => Promise.all([ctx.db.get(w.buyer.userId), ctx.db.get(w.seller.userId)]));
    expect(users.map((u) => u?.disputesLost ?? 0)).toEqual([0, 0]);
    expect(await auditActions(t)).toEqual(expect.arrayContaining(["dispute.request_info", "tx.message", "dispute.decide"]));
  });

  it("a refund decision counts as a lost dispute for the seller; withdrawing a decision reopens it", async () => {
    const t = setup();
    const w = await disputed(t);
    await w.admin.client.mutation(api.adminDisputes.decide, { id: w.disputeId, outcome: "release", publicReason: "Delivery matched the agreed description.", internalReason: "Wrong call" });
    await w.admin.client.mutation(api.adminSettlements.cancelPrepared, { txId: w.id, reason: "Decided too early" });
    expect((await w.admin.client.query(api.adminDisputes.get, { id: w.disputeId }))?.status).toBe("open");
    const { settlementIds } = await w.admin.client.mutation(api.adminDisputes.decide, { id: w.disputeId, outcome: "refund", publicReason: "The domain was not delivered as described.", internalReason: "Seller failed to provide DNS." });
    expect(settlementIds).toHaveLength(1);
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });
    expect((await getTx(t, w.id))!.status).toBe("refunded");
    expect((await t.run((ctx) => ctx.db.get(w.seller.userId)))?.disputesLost).toBe(1);
  });

  it("an unanswered request goes back to the admin after the deadline", async () => {
    const t = setup();
    const w = await disputed(t);
    await w.admin.client.mutation(api.adminDisputes.requestInfo, { id: w.disputeId, from: "buyer", message: "Which DNS records were missing exactly?", hours: 12 });
    vi.setSystemTime(Date.now() + 13 * HOUR);
    const r = await t.mutation(internal.timers.sweep, {});
    expect(r.overdue).toBe(1);
    const [q] = await (await makeUser(t, { username: "boss2", admin: true })).client.query(api.adminDisputes.queue, {});
    expect(q).toMatchObject({ status: "open", needsAdmin: true });
  });

  it("can't decide while the deal is on hold", async () => {
    const t = setup();
    const w = await disputed(t);
    await w.admin.client.mutation(api.adminTransactions.hold, { txId: w.id, reason: "Checking identity documents." });
    await expectCode(
      w.admin.client.mutation(api.adminDisputes.decide, { id: w.disputeId, outcome: "refund", publicReason: "The domain was not delivered as described.", internalReason: "x x x x" }),
      "INVALID_STATE",
    );
  });
});

describe("admins can't act on their own deals", () => {
  it("an admin linked to the seller's personal account is refused", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    await t.run(async (ctx) => {
      const a = await ctx.db.query("admins").withIndex("by_userId", (q) => q.eq("userId", w.admin.userId)).unique();
      await ctx.db.patch(a!._id, { linkedUserIds: [w.seller.userId] });
    });
    await expectCode(w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE }), "OWN_DEAL");
  });
});

describe("lifecycle edge cases (plan §2)", () => {
  it("late payment: paid after the quote expired is judged against the frozen quote", async () => {
    const t = setup();
    const { seller, buyer, admin } = await world(t);
    const id = await sentDeal(seller);
    await buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
    await buyer.client.mutation(api.payments.refreshQuote, { txId: id });
    vi.setSystemTime(Date.now() + 20 * 60_000); // the 15-minute quote has expired
    await buyer.client.mutation(api.payments.submit, { txId: id, txHash: hash("a") });
    const ev = await t.run((ctx) => ctx.db.query("txEvents").filter((q) => q.eq(q.field("type"), "submit_payment")).first());
    expect(ev?.data).toMatchObject({ quoteExpired: true, amountDue: "1537500000" });
    expect((await admin.client.query(api.adminPayments.queue, {})).submitted[0]?.quote?.expiredBeforeSubmit).toBe(true);
    expect(await admin.client.mutation(api.adminPayments.confirm, { txId: id, amount: "1500" })).toEqual({ status: "underpaid" });
  });

  it("decline cancels the deal; terms can't be accepted afterwards", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    const id = await sentDeal(seller);
    await buyer.client.mutation(api.terms.decline, { txId: id, reason: "Changed my mind" });
    expect((await getTx(t, id))!.status).toBe("cancelled");
    await expectCode(buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET }), "INVALID_STATE");
  });

  it("after the buyer cancels for a missed delivery, the seller can't deliver", async () => {
    const t = setup();
    const w = await reportedPayment(t, { deliveryWindowDays: 1 });
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: DUE });
    vi.setSystemTime(Date.now() + 2 * DAY);
    await w.buyer.client.mutation(api.deliveries.requestCancel, { txId: w.id, reason: "Nothing arrived." });
    await expectCode(
      w.seller.client.mutation(api.deliveries.markDelivered, { txId: w.id, method: "domain_push", notes: "Pushed late, sorry.", attachmentIds: [] }),
      "CANCELLED_BY_BUYER",
    );
  });
});

async function auditActions(t: T) {
  return (await t.run((ctx) => ctx.db.query("auditLog").collect())).map((a) => a.action);
}
