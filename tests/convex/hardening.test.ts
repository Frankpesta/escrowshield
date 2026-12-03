/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { RATE } from "../../convex/lib/rateLimit";
import { ALERT_EMAILS_PER_HOUR } from "../../convex/lib/notify";
import { expectCode, makeUser, setup, type T } from "./helpers";
import { baseDraft, reportedPayment, world } from "./fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
  delete process.env.RESEND_API_KEY;
});
afterEach(() => vi.useRealTimers());

const png = () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
const store = (t: T) => t.run((ctx) => ctx.storage.store(png()));

describe("upload claims", () => {
  it("won't turn a KYC document into an avatar (which would make it public, then delete it)", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "carol" });
    const doc = await store(t);
    await t.run((ctx) =>
      ctx.db.insert("kycSubmissions", {
        userId: u.userId,
        legalName: "Carol D",
        dateOfBirth: "1990-01-01",
        country: "GB",
        addressLine: "1 High St",
        city: "London",
        idType: "passport",
        idFrontId: doc,
        proofOfAddressId: doc,
        status: "pending",
        submittedAt: Date.now(),
      }),
    );
    await expectCode(u.client.mutation(api.account.setAvatar, { storageId: doc }), "INVALID_FILE");
    expect(await t.run((ctx) => ctx.db.system.get(doc))).not.toBeNull();
  });

  it("claims a file once, and only soon after upload", async () => {
    const t = setup();
    const { seller, id } = await reportedPayment(t);
    const file = await store(t);
    await seller.client.mutation(api.attachments.register, { txId: id, storageId: file, fileName: "a.png", purpose: "chat" });
    await expectCode(seller.client.mutation(api.attachments.register, { txId: id, storageId: file, fileName: "a.png", purpose: "evidence" }), "INVALID_FILE");
    await expectCode(seller.client.mutation(api.account.setAvatar, { storageId: file }), "INVALID_FILE");
    const old = await store(t);
    vi.advanceTimersByTime(25 * 3_600_000);
    // A fresh session, because sessions idle out within a day.
    const fresh = await makeUser(t, { username: "dora" });
    await expectCode(fresh.client.mutation(api.account.setAvatar, { storageId: old }), "INVALID_FILE");
  });
});

describe("rate limits", () => {
  it("caps deal invites per user per hour", async () => {
    const t = setup();
    const { seller } = await world(t);
    // Raise the tier so the per-user volume limits don't trip first.
    await t.run((ctx) => ctx.db.patch(seller.userId, { tier: 4, customLimits: { perTx: 1e7, held: 1e7, monthly: 1e8 } }));
    for (let i = 0; i < RATE.dealSend.max; i++) {
      const id = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, counterparty: `x${i}@example.com` });
      await seller.client.mutation(api.transactions.send, { id });
    }
    const id = await seller.client.mutation(api.transactions.saveDraft, { ...baseDraft, counterparty: "last@example.com" });
    await expectCode(seller.client.mutation(api.transactions.send, { id }), "RATE_LIMITED");
  });

  it("caps chat messages", async () => {
    const t = setup();
    const { seller, id } = await reportedPayment(t);
    for (let i = 0; i < RATE.chat.max; i++) await seller.client.mutation(api.messages.send, { txId: id, body: `m${i}`, attachmentIds: [] });
    await expectCode(seller.client.mutation(api.messages.send, { txId: id, body: "one more", attachmentIds: [] }), "RATE_LIMITED");
  });
});

describe("alert floods", () => {
  it("stops instant admin emails after the hourly cap, but keeps every alert in the feed", async () => {
    const t = setup();
    const { admin } = await world(t);
    const n = ALERT_EMAILS_PER_HOUR + 5;
    for (let i = 0; i < n; i++) {
      await t.mutation(api.support.createTicket, { name: "Spam", email: `s${i}@example.org`, topic: "Paying", message: "spam spam spam spam" });
    }
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const mails = await t.run((ctx) => ctx.db.query("emailOutbox").collect());
    expect(mails.filter((m) => m.subject.startsWith("[Admin] Support request")).length).toBe(ALERT_EMAILS_PER_HOUR);
    const feed = await admin.client.query(api.adminAlerts.feed, {});
    expect(feed.unread).toBe(n);
  });

  it("caps signed-out support requests overall", async () => {
    const t = setup();
    await world(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("authThrottle", { key: "support:anon", failures: 100, windowStart: Date.now(), lockCount: 0 });
    });
    const r = await t.mutation(api.support.createTicket, { name: "A", email: "a@example.org", topic: "Paying", message: "hello there team" });
    expect(r.ok).toBe(false);
    const signedIn = await makeUser(t, { username: "erin" });
    const r2 = await signedIn.client.mutation(api.support.createTicket, { name: "E", email: "erin@example.com", topic: "Paying", message: "hello there team" });
    expect(r2.ok).toBe(true);
  });
});

describe("KYC document access", () => {
  it("serves documents to admins only and logs each view (once per 10 minutes)", async () => {
    const t = setup();
    const { admin, buyer } = await world(t);
    const doc = await store(t);
    const id = await t.run((ctx) =>
      ctx.db.insert("kycSubmissions", {
        userId: buyer.userId,
        legalName: "Bob B",
        dateOfBirth: "1990-01-01",
        country: "GB",
        addressLine: "1 High St",
        city: "London",
        idType: "passport",
        idFrontId: doc,
        proofOfAddressId: doc,
        status: "pending",
        submittedAt: Date.now(),
      }),
    );
    expect(await buyer.client.mutation(internal.kyc.fileForAdmin, { id, doc: "idFront" })).toBeNull();
    expect(await admin.client.mutation(internal.kyc.fileForAdmin, { id, doc: "idFront" })).toBe(doc);
    await admin.client.mutation(internal.kyc.fileForAdmin, { id, doc: "idFront" });
    const views = () => t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((a) => a.action === "kyc.view_document"));
    expect(await views()).toHaveLength(1);
    vi.advanceTimersByTime(11 * 60_000);
    await admin.client.mutation(internal.kyc.fileForAdmin, { id, doc: "idFront" });
    expect(await views()).toHaveLength(2);
  });
});
