/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import { expectCode, makeUser, setup, type T } from "./helpers";
import { baseDraft, reportedPayment, world } from "./fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
  delete process.env.RESEND_API_KEY;
});
afterEach(() => vi.useRealTimers());

const flush = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);
const R = "reason given here";

describe("admin users", () => {
  it("finds users, shows their record, and suspends with sign-out", async () => {
    const t = setup();
    const { admin, buyer } = await reportedPayment(t);
    expect((await admin.client.query(api.adminUsers.list, { search: "bob@example.com" })).map((u) => u.username)).toEqual(["bob"]);
    expect((await admin.client.query(api.adminUsers.list, { search: "bo" })).map((u) => u.username)).toContain("bob");
    // Admin accounts aren't listed among users.
    expect((await admin.client.query(api.adminUsers.list, {})).some((u) => u.username === "boss")).toBe(false);
    const rec = await admin.client.query(api.adminUsers.get, { id: buyer.userId });
    expect(rec).toMatchObject({ username: "bob", openDeals: 1, dealCount: 1 });

    await admin.client.mutation(api.adminUsers.setStatus, { id: buyer.userId, status: "suspended", reason: R });
    await expectCode(buyer.client.query(api.account.profile, {}), "UNAUTHENTICATED");
    const audit = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(audit.some((a) => a.action === "user.suspend" && a.reason === R)).toBe(true);
    const n = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(n.some((x) => x.userId === buyer.userId && x.type === "account_status")).toBe(true);
  });

  it("won't let an admin change their own linked account", async () => {
    const t = setup();
    const { admin, buyer } = await world(t);
    const row = await t.run(async (ctx) => (await ctx.db.query("admins").withIndex("by_userId", (q) => q.eq("userId", admin.userId)).unique())!);
    await t.run((ctx) => ctx.db.patch(row._id, { linkedUserIds: [buyer.userId] }));
    await expectCode(admin.client.mutation(api.adminUsers.setStatus, { id: buyer.userId, status: "banned", reason: R }), "OWN_ACCOUNT");
  });
});

describe("assets", () => {
  it("validates receiving addresses and limits, and audits changes", async () => {
    const t = setup();
    const { admin } = await world(t);
    await expectCode(admin.client.mutation(api.adminPlatform.updateAsset, { key: "USDT_TRON", receivingAddress: "0xabc", reason: R }), "INVALID_ADDRESS");
    await expectCode(admin.client.mutation(api.adminPlatform.updateAsset, { key: "USDT_TRON", minUsdCents: 5_000, maxUsdCents: 4_000, reason: R }), "INVALID");
    const addr = "T" + "d".repeat(33);
    await admin.client.mutation(api.adminPlatform.updateAsset, { key: "USDT_TRON", receivingAddress: addr, minUsdCents: 5_000, reason: R });
    const a = (await admin.client.query(api.adminPlatform.assets, {}))[0];
    expect(a).toMatchObject({ receivingAddress: addr, minUsdCents: 5_000 });
    const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(log.find((l) => l.action === "asset.update")?.before).toMatchObject({ minUsdCents: 2_000 });
  });

  it("keeps the address already shown on a deal when the asset address changes", async () => {
    const t = setup();
    const { admin, id } = await reportedPayment(t);
    const before = (await t.run((ctx) => ctx.db.get(id)))!.receivingAddress;
    await admin.client.mutation(api.adminPlatform.updateAsset, { key: "USDT_TRON", receivingAddress: "T" + "e".repeat(33), reason: R });
    expect((await t.run((ctx) => ctx.db.get(id)))!.receivingAddress).toBe(before);
  });
});

describe("fee schedules", () => {
  it("publishes a new schedule now or later, and only new deals use it", async () => {
    const t = setup();
    const { admin, seller } = await world(t);
    await expectCode(
      admin.client.mutation(api.adminPlatform.publishFees, { bands: [{ fromUsdCents: 0, toUsdCents: 100_000, pctBps: 300, minFeeUsdCents: 500 }], reason: R }),
      "INVALID",
    );
    const oldDeal = await seller.client.mutation(api.transactions.saveDraft, baseDraft);
    await seller.client.mutation(api.transactions.send, { id: oldDeal });
    await admin.client.mutation(api.adminPlatform.publishFees, {
      bands: [
        { fromUsdCents: 0, toUsdCents: 100_000, pctBps: 500, minFeeUsdCents: 500 },
        { fromUsdCents: 100_000, pctBps: 200, minFeeUsdCents: 500 },
      ],
      reason: R,
    });
    const later = Date.now() + 7 * 86_400_000;
    await admin.client.mutation(api.adminPlatform.publishFees, { bands: [{ fromUsdCents: 0, pctBps: 100, minFeeUsdCents: 0 }], effectiveFrom: later, reason: R });
    const s = await admin.client.query(api.adminPlatform.feeSchedules, {});
    expect(s.current?.bands.map((b) => b.pctBps)).toEqual([500, 200]);
    expect(s.upcoming.map((u) => u.effectiveFrom)).toEqual([later]);
    // $1,500 now falls in the 2% band; the deal sent earlier kept 5%. Both split 50/50.
    const newDeal = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, counterparty: "new@example.com" });
    await seller.client.mutation(api.transactions.send, { id: newDeal });
    expect((await t.run((ctx) => ctx.db.get(newDeal)))!).toMatchObject({ feeUsdCents: 3_000, buyerFeeUsdCents: 1_500, sellerFeeUsdCents: 1_500, feePayer: "split" });
    expect((await t.run((ctx) => ctx.db.get(oldDeal)))!.feeUsdCents).toBe(7_500);

    await admin.client.mutation(api.adminPlatform.cancelScheduledFees, { effectiveFrom: later, reason: R });
    expect((await admin.client.query(api.adminPlatform.feeSchedules, {})).upcoming).toHaveLength(0);
    await expectCode(admin.client.mutation(api.adminPlatform.cancelScheduledFees, { effectiveFrom: s.current!.effectiveFrom, reason: R }), "INVALID_STATE");
  });
});

describe("support", () => {
  it("runs a ticket from the contact form to an admin reply and a user follow-up", async () => {
    const t = setup();
    const { admin, buyer } = await world(t);
    await buyer.client.mutation(api.support.createTicket, { name: "Bob", email: "bob@example.com", topic: "Paying", message: "Which network should I use?" });
    const [ticket] = await admin.client.query(api.adminSupport.list, { status: "open" });
    await admin.client.mutation(api.adminSupport.reply, { id: ticket.id, body: "Use the network shown on your payment page.", status: "pending" });
    await flush(t);
    const mine = await buyer.client.query(api.support.mine, {});
    expect(mine[0]).toMatchObject({ status: "pending", replies: [{ by: "admin" }] });
    const mails = await t.run((ctx) => ctx.db.query("emailOutbox").collect());
    expect(mails.some((m) => m.to === "bob@example.com" && m.subject === "Re: Paying")).toBe(true);

    await buyer.client.mutation(api.support.reply, { id: ticket.id, body: "Thanks, done." });
    expect((await admin.client.query(api.adminSupport.get, { id: ticket.id }))?.status).toBe("open");
    const other = await makeUser(t, { username: "eve" });
    await expectCode(other.client.mutation(api.support.reply, { id: ticket.id, body: "sneaky" }), "NOT_FOUND");
  });
});

describe("admin team", () => {
  it("invites, refuses self-deactivation, keeps one admin active, and checks the IP list", async () => {
    const t = setup();
    const { admin } = await world(t);
    await expectCode(admin.client.mutation(api.adminTeam.invite, { email: "bob@example.com", reason: R }), "INVALID");
    await admin.client.mutation(api.adminTeam.invite, { email: "newadmin@example.com", reason: R });
    const team = await admin.client.query(api.adminTeam.list, {});
    expect(team.invites.map((i) => i.email)).toEqual(["newadmin@example.com"]);
    const me = team.admins.find((a) => a.isMe)!;
    await expectCode(admin.client.mutation(api.adminTeam.setActive, { id: me.id, active: false, reason: R }), "INVALID");
    await expectCode(admin.client.mutation(api.adminTeam.setIpAllowlist, { id: me.id, ips: ["not-an-ip"], reason: R }), "INVALID");

    const second = await makeUser(t, { username: "boss2", admin: true });
    const row2 = (await admin.client.query(api.adminTeam.list, {})).admins.find((a) => a.userId === second.userId)!;
    await admin.client.mutation(api.adminTeam.setActive, { id: row2.id, active: false, reason: R });
    await expectCode(second.client.query(api.adminTeam.list, {}), "UNAUTHENTICATED");
  });

  it("links an admin's personal account", async () => {
    const t = setup();
    const { admin } = await world(t);
    const me = (await admin.client.query(api.adminTeam.list, {})).admins.find((a) => a.isMe)!;
    await admin.client.mutation(api.adminTeam.linkAccount, { id: me.id, account: "@bob", reason: R });
    expect((await admin.client.query(api.adminTeam.list, {})).admins.find((a) => a.isMe)!.linked.map((l) => l.username)).toEqual(["bob"]);
    await expectCode(admin.client.mutation(api.adminTeam.unlinkAccount, { id: me.id, userId: (await admin.client.query(api.adminTeam.list, {})).admins[0].linked[0].id, reason: R }), "INVALID");
  });
});

describe("content CMS", () => {
  it("creates drafts, refuses HTML and unsafe links, and publishes", async () => {
    const t = setup();
    const { admin } = await world(t);
    await expectCode(admin.client.mutation(api.adminContent.save, { kind: "faq", slug: "Bad Slug", title: "Title", body: "Body text here", order: 0 }), "INVALID");
    await expectCode(admin.client.mutation(api.adminContent.save, { kind: "faq", slug: "x", title: "Title", body: "Hi <script>alert(1)</script>", order: 0 }), "INVALID");
    await expectCode(admin.client.mutation(api.adminContent.save, { kind: "faq", slug: "x", title: "Title", body: "See [this](javascript:alert(1))", order: 0 }), "INVALID");
    const id = await admin.client.mutation(api.adminContent.save, { kind: "faq", slug: "how-long", title: "How long does it take?", body: "Usually **one day**.", order: 1 });
    expect(await t.query(api.content.listFaq, {})).toHaveLength(0);
    await admin.client.mutation(api.adminContent.setPublished, { id, published: true });
    expect((await t.query(api.content.listFaq, {})).map((f) => f.slug)).toEqual(["how-long"]);
    await expectCode(admin.client.mutation(api.adminContent.save, { kind: "faq", slug: "how-long", title: "Duplicate", body: "Another body", order: 2 }), "TAKEN");
  });

  it("needs a published category before an article goes live", async () => {
    const t = setup();
    const { admin } = await world(t);
    await expectCode(
      admin.client.mutation(api.adminContent.save, { kind: "help_article", slug: "a", title: "Article", body: "Body text here", category: "nope", order: 0 }),
      "INVALID",
    );
    const cat = await admin.client.mutation(api.adminContent.save, { kind: "help_category", slug: "paying", title: "Paying", body: "", order: 0 });
    const art = await admin.client.mutation(api.adminContent.save, { kind: "help_article", slug: "a", title: "Article", body: "Body text here", category: "paying", order: 0 });
    await expectCode(admin.client.mutation(api.adminContent.setPublished, { id: art, published: true }), "INVALID_STATE");
    await admin.client.mutation(api.adminContent.setPublished, { id: cat, published: true });
    await admin.client.mutation(api.adminContent.setPublished, { id: art, published: true });
    await expectCode(admin.client.mutation(api.adminContent.remove, { id: cat, reason: R }), "INVALID_STATE");
  });
});

describe("reports", () => {
  it("counts funded volume and fees by month", async () => {
    const t = setup();
    const { admin, id, buyer, seller } = await reportedPayment(t);
    await admin.client.mutation(api.adminPayments.confirm, { txId: id, amount: "1537.5" });
    const r = await admin.client.query(api.adminReports.monthly, { tzOffsetMinutes: 0 });
    const dec = r.months[r.months.length - 1];
    expect(dec).toMatchObject({ dealsStarted: 1, dealsFunded: 1, fundedUsdCents: 150_000 });
    expect(r.byAsset).toEqual([{ key: "USDT_TRON", fundedUsdCents: 150_000, deals: 1 }]);
    expect(dec.newUsers).toBeGreaterThanOrEqual(2);
    void buyer;
    void seller;
  });
});

describe("receipts", () => {
  it("is available to both parties once the deal is completed, never to others", async () => {
    const t = setup();
    const w = await reportedPayment(t);
    expect(await w.buyer.client.query(api.receipts.forTx, { txId: w.id })).toBeNull();
    await w.admin.client.mutation(api.adminPayments.confirm, { txId: w.id, amount: "1537.5" });
    await w.seller.client.mutation(api.deliveries.markDelivered, { txId: w.id, method: "domain_push", notes: "Pushed to your registrar account.", attachmentIds: [] });
    await w.buyer.client.mutation(api.deliveries.accept, { txId: w.id });
    await w.admin.client.mutation(api.adminSettlements.prepare, { txId: w.id, kind: "release", reason: R });
    await w.admin.client.mutation(api.adminSettlements.credit, { txId: w.id });

    const seller = (await w.seller.client.query(api.receipts.forTx, { txId: w.id }))!;
    expect(seller).toMatchObject({ status: "completed", viewerRole: "seller", amountReceived: "1537.5" });
    expect(seller.settlements[0]).toMatchObject({ to: "seller", toBalance: true, txHash: null, amount: "1462.5" });
    const buyer = (await w.buyer.client.query(api.receipts.forTx, { txId: w.id }))!;
    expect(buyer.settlements[0]).toMatchObject({ to: "seller", destination: null });
    const eve = await makeUser(t, { username: "eve", kycStatus: "approved" });
    await expectCode(eve.client.query(api.receipts.forTx, { txId: w.id }), "NOT_FOUND");
  });
});

describe("adding and removing assets", () => {
  const SOL = {
    key: "SOL",
    symbol: "SOL",
    name: "Solana",
    network: "Solana",
    decimals: 9,
    addressRegex: "^[1-9A-HJ-NP-Za-km-z]{32,44}$",
    txHashRegex: "^[1-9A-HJ-NP-Za-km-z]{64,90}$",
    explorerTxUrl: "https://solscan.io/tx/{hash}",
    explorerAddressUrl: "https://solscan.io/account/{address}",
    memoRequired: false,
    tickers: { coinbase: "SOL-USD", kraken: "SOLUSD" },
    minUsdCents: 2_000,
    maxUsdCents: 10_000_000,
    reason: R,
  };

  it("adds a new asset disabled, and only enables it with an address and a live price", async () => {
    const t = setup();
    const { admin } = await world(t);
    await expectCode(admin.client.mutation(api.adminPlatform.createAsset, { ...SOL, addressRegex: "[a-z" }), "INVALID");
    await expectCode(admin.client.mutation(api.adminPlatform.createAsset, { ...SOL, explorerTxUrl: "http://solscan.io/tx/{hash}" }), "INVALID");
    await expectCode(admin.client.mutation(api.adminPlatform.createAsset, { ...SOL, tickers: {} }), "INVALID");
    await admin.client.mutation(api.adminPlatform.createAsset, SOL);
    await expectCode(admin.client.mutation(api.adminPlatform.createAsset, SOL), "TAKEN");
    const row = (await admin.client.query(api.adminPlatform.assets, {})).find((a) => a.key === "SOL")!;
    expect(row).toMatchObject({ enabled: false, receivingAddress: null, archived: false });

    const addr = "7".repeat(40);
    await admin.client.mutation(api.adminPlatform.updateAsset, { key: "SOL", receivingAddress: addr, reason: R });
    await expectCode(admin.client.mutation(api.adminPlatform.updateAsset, { key: "SOL", enabled: true, reason: R }), "NO_PRICE");
    await t.run((ctx) => ctx.db.insert("prices", { coingeckoId: "sym:sol", usd: "150", updatedAt: Date.now() }));
    await admin.client.mutation(api.adminPlatform.updateAsset, { key: "SOL", enabled: true, reason: R });
    expect((await t.query(api.assets.listEnabled, {})).map((a) => a.key)).toContain("SOL");
  });

  it("deletes an unused asset, archives a used one, and refuses while deals are in progress", async () => {
    const t = setup();
    const { admin, id } = await reportedPayment(t);
    await admin.client.mutation(api.adminPlatform.createAsset, SOL);
    expect(await admin.client.query(api.adminPlatform.removalCheck, { key: "SOL" })).toMatchObject({ willArchive: false });
    expect(await admin.client.mutation(api.adminPlatform.removeAsset, { key: "SOL", reason: R })).toEqual({ archived: false });
    expect((await admin.client.query(api.adminPlatform.assets, {})).some((a) => a.key === "SOL")).toBe(false);

    await expectCode(admin.client.mutation(api.adminPlatform.removeAsset, { key: "USDT_TRON", reason: R }), "IN_USE");
    await t.run((ctx) => ctx.db.patch(id, { status: "completed" }));
    expect(await admin.client.mutation(api.adminPlatform.removeAsset, { key: "USDT_TRON", reason: R })).toEqual({ archived: true });
    const archived = (await admin.client.query(api.adminPlatform.assets, {})).find((a) => a.key === "USDT_TRON")!;
    expect(archived).toMatchObject({ archived: true, enabled: false });
    expect((await t.query(api.assets.listEnabled, {})).some((a) => a.key === "USDT_TRON")).toBe(false);
    await expectCode(admin.client.mutation(api.adminPlatform.updateAsset, { key: "USDT_TRON", enabled: true, reason: R }), "INVALID_STATE");
    await admin.client.mutation(api.adminPlatform.restoreAsset, { key: "USDT_TRON", reason: R });
    await admin.client.mutation(api.adminPlatform.updateAsset, { key: "USDT_TRON", enabled: true, reason: R });
  });

  it("validates payment hashes with the asset's own format", async () => {
    const { isValidTxHash } = await import("../../convex/lib/txRules");
    const sol = { addressRegex: SOL.addressRegex, txHashRegex: SOL.txHashRegex };
    expect(isValidTxHash(sol, "5".repeat(88))).toBe(true);
    expect(isValidTxHash(sol, "a".repeat(64) + "0")).toBe(false);
    // Built-in assets without a stored format keep the old behaviour.
    expect(isValidTxHash({ addressRegex: "^0x[a-fA-F0-9]{40}$" }, "0x" + "a".repeat(64))).toBe(true);
  });
});
