/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { emailAllowed, PREF_GROUPS } from "../../convex/lib/notificationCatalogue";
import { expectCode, setup, type T } from "./helpers";
import { baseDraft, BUYER_WALLET, reportedPayment, SELLER_WALLET, world } from "./fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
  delete process.env.RESEND_API_KEY;
});
afterEach(() => vi.useRealTimers());

const outbox = (t: T) => t.run((ctx) => ctx.db.query("emailOutbox").collect());
const flush = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);

describe("notification catalogue", () => {
  it("maps every type to one group, and only disableable groups follow prefs", () => {
    const seen = new Set<string>();
    for (const g of PREF_GROUPS) for (const type of g.types) {
      expect(seen.has(type), `${type} listed twice`).toBe(false);
      seen.add(type);
    }
    expect(emailAllowed("chat", { chat: { inApp: true, email: false } })).toBe(false);
    expect(emailAllowed("payment_confirmed", { money: { inApp: true, email: false } })).toBe(true);
    expect(emailAllowed("something_new", undefined)).toBe(true);
  });
});

describe("preferences", () => {
  it("lets users turn optional emails off, but not money or security ones", async () => {
    const t = setup();
    const { buyer } = await world(t);
    await buyer.client.mutation(api.notifications.setPref, { key: "terms", email: false });
    const prefs = await buyer.client.query(api.notifications.prefs, {});
    expect(prefs.find((p) => p.key === "terms")?.email).toBe(false);
    expect(prefs.find((p) => p.key === "money")).toMatchObject({ canDisable: false, email: true });
    await expectCode(buyer.client.mutation(api.notifications.setPref, { key: "money", email: false }), "INVALID");
    await expectCode(buyer.client.mutation(api.notifications.setPref, { key: "nope", email: false }), "INVALID");
  });

  it("still records the in-app notification when the email is off", async () => {
    const t = setup();
    const { seller, buyer } = await world(t);
    await seller.client.mutation(api.notifications.setPref, { key: "terms", email: false });
    const id = await buyer.client.mutation(api.transactions.saveDraft, { ...baseDraft, role: "buyer", counterparty: "@alice", myAddress: BUYER_WALLET });
    await buyer.client.mutation(api.transactions.send, { id });
    await seller.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: SELLER_WALLET });
    await flush(t);
    const feed = await buyer.client.query(api.notifications.list, { paginationOpts: { numItems: 20, cursor: null } });
    expect(feed.page.some((n) => n.type === "terms_accepted")).toBe(true);
    // The buyer kept emails on: the terms email reached them with the deal card.
    const mails = await outbox(t);
    const mail = mails.find((m) => m.to === "bob@example.com" && m.subject.includes("example.com domain"));
    expect(mail?.html).toContain("ES-");
  });
});

describe("feed", () => {
  it("counts unread, marks one or all read, and never shows another user's items", async () => {
    const t = setup();
    const { buyer, seller } = await reportedPayment(t);
    const unread = await seller.client.query(api.notifications.unreadCount, {});
    expect(unread).toBeGreaterThan(0);
    const page = await seller.client.query(api.notifications.list, { paginationOpts: { numItems: 20, cursor: null }, unreadOnly: true });
    await seller.client.mutation(api.notifications.markRead, { id: page.page[0].id as never });
    expect(await seller.client.query(api.notifications.unreadCount, {})).toBe(unread - 1);
    await expectCode(buyer.client.mutation(api.notifications.markRead, { id: page.page[1]?.id ?? (page.page[0].id as never) }), "NOT_FOUND");
    await seller.client.mutation(api.notifications.markAllRead, {});
    expect(await seller.client.query(api.notifications.unreadCount, {})).toBe(0);
  });
});

describe("chat email batching", () => {
  it("sends one email for a burst of messages, after 10 minutes", async () => {
    const t = setup();
    const { buyer, seller, id } = await reportedPayment(t);
    await flush(t);
    const before = (await outbox(t)).length;
    for (const body of ["hi", "are you there?", "domain pushed?"]) {
      await seller.client.mutation(api.messages.send, { txId: id, body, attachmentIds: [] });
    }
    await flush(t);
    const chat = (await outbox(t)).slice(before).filter((m) => m.to === "bob@example.com");
    expect(chat).toHaveLength(1);
    expect(chat[0].subject).toContain("3 new messages from @alice");
    expect(buyer.email).toBe("bob@example.com");
  });

  it("skips the email when the chat was read in time", async () => {
    const t = setup();
    const { buyer, seller, id } = await reportedPayment(t);
    await flush(t);
    const before = (await outbox(t)).length;
    await seller.client.mutation(api.messages.send, { txId: id, body: "hello", attachmentIds: [] });
    await buyer.client.mutation(api.messages.markRead, { txId: id });
    await flush(t);
    expect((await outbox(t)).slice(before).filter((m) => m.to === "bob@example.com")).toHaveLength(0);
  });

  it("respects the chat email preference", async () => {
    const t = setup();
    const { buyer, seller, id } = await reportedPayment(t);
    await buyer.client.mutation(api.notifications.setPref, { key: "chat", email: false });
    await flush(t);
    const before = (await outbox(t)).length;
    await seller.client.mutation(api.messages.send, { txId: id, body: "hello", attachmentIds: [] });
    await flush(t);
    expect((await outbox(t)).slice(before).filter((m) => m.to === "bob@example.com")).toHaveLength(0);
  });
});

describe("admin alerts", () => {
  it("alerts admins in the console and by email when a payment needs confirming", async () => {
    const t = setup();
    const { admin } = await reportedPayment(t);
    await flush(t);
    const feed = await admin.client.query(api.adminAlerts.feed, {});
    expect(feed.items[0]).toMatchObject({ kind: "payment_to_confirm", link: "/admin/payments", read: false });
    expect(feed.unread).toBeGreaterThan(0);
    expect((await outbox(t)).some((m) => m.to === "boss@example.com" && m.subject.startsWith("[Admin] Payment to confirm"))).toBe(true);
    await admin.client.mutation(api.adminAlerts.markAllRead, {});
    expect((await admin.client.query(api.adminAlerts.feed, {})).unread).toBe(0);
  });

  it("sends alerts to the configured list and can stop instant emails", async () => {
    const t = setup();
    const { admin, seller, buyer } = await world(t);
    await expectCode(
      admin.client.mutation(api.adminAlerts.setSettings, { adminEmails: ["not-an-email"], instantEmail: true, dailyDigest: true }),
      "INVALID",
    );
    await admin.client.mutation(api.adminAlerts.setSettings, { adminEmails: ["Ops@Example.com"], instantEmail: false, dailyDigest: true });
    expect(await admin.client.query(api.adminAlerts.settings, {})).toMatchObject({ adminEmails: ["ops@example.com"], effectiveRecipients: ["ops@example.com"] });
    const id = await seller.client.mutation(api.transactions.saveDraft, baseDraft);
    await seller.client.mutation(api.transactions.send, { id });
    await buyer.client.mutation(api.terms.accept, { txId: id, version: 1, myAddress: BUYER_WALLET });
    await buyer.client.mutation(api.payments.refreshQuote, { txId: id });
    await buyer.client.mutation(api.payments.submit, { txId: id, txHash: "a".repeat(64) });
    await flush(t);
    // The console feed still gets the alert; only the instant email is off.
    expect((await admin.client.query(api.adminAlerts.feed, {})).items[0]?.kind).toBe("payment_to_confirm");
    expect((await outbox(t)).some((m) => m.subject.startsWith("[Admin]"))).toBe(false);

    await t.mutation(internal.notifications.dailyDigest, {});
    await flush(t);
    const digest = (await outbox(t)).filter((m) => m.subject.startsWith("[Admin] Daily digest"));
    expect(digest.map((m) => m.to)).toEqual(["ops@example.com"]);
    expect(digest[0].text).toContain("Payments to confirm");
  });
});

describe("platform settings", () => {
  it("validates, saves and audits editable settings", async () => {
    const t = setup();
    const { admin, buyer } = await world(t);
    const upd = (key: "timers.inviteDays" | "tiers.limits" | "site.banner" | "payments.overpayTolerancePct", value: unknown) =>
      admin.client.mutation(api.adminSettings.update, { key, value, reason: "ops change" });
    await expectCode(upd("timers.inviteDays", 0), "INVALID");
    await expectCode(upd("timers.inviteDays", 2.5), "INVALID");
    await expectCode(upd("payments.overpayTolerancePct", 9), "INVALID");
    await upd("timers.inviteDays", 10);

    const limits = (await admin.client.query(api.adminSettings.all, {})).tierLimits;
    // Tier 2 below tier 1, and held below per-deal, are both refused.
    await expectCode(upd("tiers.limits", { ...limits, 2: { perTx: 500, held: 20_000, monthly: 50_000 } }), "INVALID");
    await expectCode(upd("tiers.limits", { ...limits, 1: { perTx: 1_000, held: 900, monthly: 5_000 } }), "INVALID");
    await upd("tiers.limits", { ...limits, 1: { perTx: 1_500, held: 2_000, monthly: 5_000 } });

    await expectCode(upd("site.banner", { text: "hi", tone: "info" }), "INVALID");
    await upd("site.banner", { text: "  Planned maintenance on Sunday 02:00 UTC.  ", tone: "warning" });
    expect((await buyer.client.query(api.platform.status, {})).banner).toEqual({ text: "Planned maintenance on Sunday 02:00 UTC.", tone: "warning" });

    const s = await admin.client.query(api.adminSettings.all, {});
    expect(s.inviteDays).toBe(10);
    expect(s.tierLimits[1].perTx).toBe(1_500);
    const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(log.filter((l) => l.action.startsWith("settings.")).map((l) => l.action)).toEqual([
      "settings.timers.inviteDays",
      "settings.tiers.limits",
      "settings.site.banner",
    ]);
  });
});
