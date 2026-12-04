/**
 * Dev-only maintenance and E2E helpers. Internal: callable only from the CLI/dashboard, e.g.
 *   npx convex run devTools:removeTestAccounts
 * Every function refuses to run when APP_URL is not localhost, and only touches
 * @example.com accounts.
 */
import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { applyTransition } from "./lib/transitions";
import { notifyUser } from "./lib/notify";

function devOnly() {
  if (!(process.env.APP_URL ?? "").startsWith("http://localhost")) throw new Error("Dev deployments only.");
}

async function deleteTransaction(ctx: MutationCtx, txId: Id<"transactions">) {
  for (const r of await ctx.db.query("termsVersions").withIndex("by_tx_version", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("txEvents").withIndex("by_tx_at", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("messages").withIndex("by_tx_at", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("deliveries").withIndex("by_tx", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("disputes").withIndex("by_tx", (q) => q.eq("txId", txId)).collect()) {
    for (const e of await ctx.db.query("disputeEvidence").withIndex("by_dispute", (q) => q.eq("disputeId", r._id)).collect()) await ctx.db.delete(e._id);
    await ctx.db.delete(r._id);
  }
  for (const r of await ctx.db.query("riskEvents").withIndex("by_tx", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("settlements").withIndex("by_tx_kind", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("holdingsLedger").withIndex("by_tx", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("txNotes").withIndex("by_tx_at", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("attachments").withIndex("by_tx_purpose", (q) => q.eq("txId", txId)).collect()) {
    await ctx.storage.delete(r.storageId);
    await ctx.db.delete(r._id);
  }
  await ctx.db.delete(txId);
}

export const removeTestAccounts = internalMutation({
  args: {},
  handler: async (ctx) => {
    devOnly();
    const users = (await ctx.db.query("users").collect()).filter((u) => u.email.endsWith("@example.com"));
    // Admin alerts about test users or test deals sit in real admins' feeds too: clear those first.
    const names = users.flatMap((u) => [`@${u.username}`, `${u.username}:`, u.email]);
    const tickets = (await ctx.db.query("supportTickets").collect()).filter((t) => t.email.endsWith("@example.com"));
    const ticketLinks = tickets.map((t) => `/admin/support?id=${t._id}`);
    const testTx = new Set<string>();
    for (const u of users) {
      for (const t of await ctx.db.query("transactions").withIndex("by_buyer_status", (q) => q.eq("buyerId", u._id)).collect()) testTx.add(t._id);
      for (const t of await ctx.db.query("transactions").withIndex("by_seller_status", (q) => q.eq("sellerId", u._id)).collect()) testTx.add(t._id);
    }
    for (const n of await ctx.db.query("notifications").collect()) {
      if (!n.type.startsWith("admin.")) continue;
      const text = `${n.title} ${n.body}`;
      if ((n.txId && testTx.has(n.txId)) || names.some((x) => text.includes(x)) || text.includes("ES-DEMO") || ticketLinks.includes(n.link ?? "")) await ctx.db.delete(n._id);
    }
    for (const t of tickets) await ctx.db.delete(t._id);
    let deals = 0;
    for (const u of users) {
      const txs = [
        ...(await ctx.db.query("transactions").withIndex("by_buyer_status", (q) => q.eq("buyerId", u._id)).collect()),
        ...(await ctx.db.query("transactions").withIndex("by_seller_status", (q) => q.eq("sellerId", u._id)).collect()),
      ];
      for (const tx of txs) {
        if (await ctx.db.get(tx._id)) {
          await deleteTransaction(ctx, tx._id);
          deals++;
        }
      }
      for (const s of await ctx.db.query("authSessions").withIndex("by_user_state", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(s._id);
      for (const c of await ctx.db.query("credentials").withIndex("by_user", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(c._id);
      for (const a of await ctx.db.query("admins").withIndex("by_userId", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(a._id);
      for (const l of await ctx.db.query("sessionsLog").withIndex("by_user_at", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(l._id);
      for (const k of await ctx.db.query("kycSubmissions").withIndex("by_user", (q) => q.eq("userId", u._id)).collect()) {
        for (const f of [k.idFrontId, k.idBackId, k.proofOfAddressId]) if (f) await ctx.storage.delete(f);
        await ctx.db.delete(k._id);
      }
      for (const n of await ctx.db.query("notifications").withIndex("by_user_at", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(n._id);
      for (const b of await ctx.db.query("balances").withIndex("by_user", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(b._id);
      for (const e of await ctx.db.query("balanceEntries").withIndex("by_user_at", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(e._id);
      for (const w of await ctx.db.query("withdrawals").withIndex("by_user", (q) => q.eq("userId", u._id)).collect()) {
        if (w.txHash) for (const l of await ctx.db.query("holdingsLedger").withIndex("by_refId", (q) => q.eq("refId", w.txHash)).collect()) await ctx.db.delete(l._id);
        await ctx.db.delete(w._id);
      }
      for (const np of await ctx.db.query("notificationPrefs").withIndex("by_user", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(np._id);
      for (const w of await ctx.db.query("payoutWallets").withIndex("by_user", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(w._id);
      for (const r of await ctx.db.query("riskEvents").withIndex("by_user", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(r._id);
      await ctx.db.delete(u._id);
    }
    for (const t of await ctx.db.query("authTokens").collect()) if (t.email.endsWith("@example.com")) await ctx.db.delete(t._id);
    for (const e of await ctx.db.query("emailOutbox").collect()) if (e.to.endsWith("@example.com")) await ctx.db.delete(e._id);
    for (const th of await ctx.db.query("authThrottle").collect()) await ctx.db.delete(th._id);
    return { removedUsers: users.length, removedDeals: deals };
  },
});

/** E2E: mark a test account's email verified and its KYC approved (skips the review UI). */
export const e2eApprove = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    devOnly();
    if (!email.endsWith("@example.com")) throw new Error("Test accounts only.");
    const u = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!u) throw new Error("No such user");
    const now = Date.now();
    await ctx.db.patch(u._id, { emailVerifiedAt: u.emailVerifiedAt ?? now, kycStatus: "approved", kycApprovedAt: now, tier: Math.max(1, u.tier), updatedAt: now });
  },
});

/** E2E: stand-in for the admin payment confirmation (M5) on a test deal. */
export const e2eConfirmPayment = internalMutation({
  args: { ref: v.string() },
  handler: async (ctx, { ref }) => {
    devOnly();
    const tx = await ctx.db
      .query("transactions")
      .withIndex("by_ref", (q) => q.eq("ref", ref))
      .unique();
    if (!tx || !tx.quote) throw new Error("No such deal, or no quote yet");
    const buyer = tx.buyerId ? await ctx.db.get(tx.buyerId) : null;
    if (!buyer?.email.endsWith("@example.com")) throw new Error("Test deals only.");
    // Same ledger entry the real admin confirmation writes, so Holdings stays consistent.
    await ctx.db.insert("holdingsLedger", { assetKey: tx.assetKey, direction: "in", amount: tx.quote.amountDue, txId: tx._id, refType: "payment", refId: tx.paymentTxHash, note: "e2e", at: Date.now() });
    await applyTransition(ctx, tx, "payment_confirmed", { actor: "admin" }, {
      patch: { amountReceived: tx.quote.amountDue, deliveryDeadline: Date.now() + tx.deliveryWindowDays * 86_400_000 },
      data: { e2e: true },
    });
  },
});

/** E2E / UI checks: turn a test account into an active admin (dev only, @example.com only). */
export const e2eMakeAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    devOnly();
    if (!email.endsWith("@example.com")) throw new Error("Test accounts only.");
    const u = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!u) throw new Error("No such user");
    await ctx.db.patch(u._id, { isAdminAccount: true, emailVerifiedAt: u.emailVerifiedAt ?? Date.now() });
    const existing = await ctx.db
      .query("admins")
      .withIndex("by_userId", (q) => q.eq("userId", u._id))
      .unique();
    if (!existing) await ctx.db.insert("admins", { userId: u._id, active: true, ipAllowlist: [], linkedUserIds: [], createdAt: Date.now() });
  },
});

/**
 * UI checks: backdated demo deals between two @example.com users so the admin charts have
 * something to draw. Events are inserted oldest-first so their order matches their time.
 */
export const e2eDemoDeals = internalMutation({
  args: { sellerEmail: v.string(), buyerEmail: v.string(), count: v.number() },
  handler: async (ctx, a) => {
    devOnly();
    const byEmail = (email: string) =>
      ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .unique();
    const seller = await byEmail(a.sellerEmail);
    const buyer = await byEmail(a.buyerEmail);
    if (!seller || !buyer || !seller.email.endsWith("@example.com") || !buyer.email.endsWith("@example.com")) throw new Error("Two @example.com users required.");
    const DAY = 86_400_000;
    const now = Date.now();
    const statuses = ["completed", "completed", "completed", "funded", "delivered", "accepted", "awaiting_payment", "payment_submitted", "pending_acceptance", "disputed"] as const;
    type Ev = { txId: Id<"transactions">; type: string; from?: string; to?: string; actor: "user" | "admin" | "system"; at: number };
    const events: Ev[] = [];
    let seed = 7;
    const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < Math.min(a.count, 80); i++) {
      const status = statuses[i % statuses.length]!;
      const startedAt = now - Math.floor(rand() * 55 * DAY) - 2 * DAY;
      const price = (Math.round(rand() * 40) + 2) * 2_500 * 10;
      const fee = Math.max(1_000, Math.round(price * 0.0325));
      const funded = ["completed", "funded", "delivered", "accepted", "disputed"].includes(status);
      const txId = await ctx.db.insert("transactions", {
        ref: `ES-D${String(i).padStart(4, "0")}`,
        status,
        title: ["example.com domain", "SaaS template", "Newsletter business", "USDT → BTC swap", "Shopify store"][i % 5]!,
        category: (["domains", "digital_goods", "online_business", "crypto_swap", "online_business"] as const)[i % 5]!,
        description: "Demo deal for the admin dashboard.",
        creatorId: seller._id,
        creatorRole: "seller",
        buyerId: buyer._id,
        sellerId: seller._id,
        priceUsdCents: price,
        assetKey: "USDT_TRON",
        feePayer: "buyer",
        feeUsdCents: fee,
        buyerFeeUsdCents: fee,
        sellerFeeUsdCents: 0,
        currentTermsVersion: 1,
        deliveryWindowDays: 7,
        quote: funded || status === "payment_submitted" ? { usdPerUnit: "1", amountDue: String((price + fee) * 10_000), createdAt: startedAt, expiresAt: startedAt + 900_000 } : undefined,
        amountReceived: funded ? String((price + fee) * 10_000) : undefined,
        sellerPayoutAddress: "T" + "a".repeat(33),
        buyerRefundAddress: "T" + "b".repeat(33),
        lockedAt: status === "pending_acceptance" ? undefined : startedAt,
        refundDue: false,
        flags: [],
        updatedAt: now,
      });
      if (status === "disputed") {
        const disputeId = await ctx.db.insert("disputes", {
          txId,
          openedBy: buyer._id,
          reason: "not_as_described",
          description: "The site was delivered without the admin login and two plugins are missing.",
          status: "open",
          openedAt: now - DAY,
        });
        await ctx.db.insert("disputeEvidence", { disputeId, submittedBy: seller._id, submitterType: "user", text: "All files were in the zip. The plugins were never part of the listing.", attachmentIds: [], at: now - 12 * 3_600_000 });
      }
      if (i === 3) await ctx.db.insert("riskEvents", { txId, rule: "shared_ip", severity: "high", details: { ips: ["203.0.113.7"] }, resolved: false, at: now - 3_600_000 });
      events.push({ txId, type: "send", to: "pending_acceptance", actor: "user", at: startedAt });
      if (funded) events.push({ txId, type: "payment_confirmed", from: "payment_submitted", to: "funded", actor: "admin", at: startedAt + Math.floor(rand() * 2 * DAY) + 3_600_000 });
      if (status === "completed") events.push({ txId, type: "mark_released", from: "accepted", to: "completed", actor: "admin", at: Math.min(now - 60_000, startedAt + 2 * DAY + Math.floor(rand() * 3 * DAY)) });
    }
    events.sort((x, y) => x.at - y.at);
    for (const e of events) {
      await ctx.db.insert("txEvents", { txId: e.txId, type: e.type, fromStatus: e.from as never, toStatus: e.to as never, actorType: e.actor, actorId: e.actor === "user" ? seller._id : undefined, at: e.at });
    }
    return { deals: Math.min(a.count, 80), events: events.length };
  },
});

/** UI checks: one sample notification per group for a test account (in-app only), plus admin alerts. */
export const e2eNotifications = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    devOnly();
    if (!email.endsWith("@example.com")) throw new Error("Test accounts only.");
    const u = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!u) throw new Error("No such user");
    const samples = [
      { type: "payment_confirmed", title: "Payment secured: Premium domain bundle", body: "We confirmed 1,548.75 USDT on Tron. The seller can now deliver." },
      { type: "chat", title: "New message from @m7seller", body: "Pushed the domain to your registrar, can you check?" },
      { type: "delivered", title: "Delivered: Premium domain bundle", body: "The seller marked the deal as delivered and uploaded proof. Check it, then accept or open a dispute." },
      { type: "counter_offer", title: "Counter-offer: Online store", body: "@m7seller proposed new terms: $2,400 instead of $2,000." },
      { type: "dispute_decided", title: "Dispute decided: Course licence", body: "Refund to buyer. The files didn't match the listing." },
      { type: "kyc_approved", title: "You're verified", body: "Your identity has been verified. You can now trade." },
    ];
    for (const n of samples) await notifyUser(ctx, u._id, { ...n, link: "/app/transactions", email: false });
    // Sample admin alerts go to test admins only (feed entries, no email).
    const now = Date.now();
    for (const a of await ctx.db.query("admins").collect()) {
      const admin = await ctx.db.get(a.userId);
      if (!a.active || !admin?.email.endsWith("@example.com")) continue;
      await ctx.db.insert("notifications", { userId: admin._id, type: "admin.payment_to_confirm", title: "Payment to confirm: ES-DEMO1", body: "The buyer submitted a payment hash. Check it on the explorer.", link: "/admin/payments", at: now });
      await ctx.db.insert("notifications", { userId: admin._id, type: "admin.dispute_opened", title: "Dispute opened: ES-DEMO2", body: "A buyer opened a dispute on a demo deal.", link: "/admin/disputes", at: now });
    }
    return samples.length;
  },
});
