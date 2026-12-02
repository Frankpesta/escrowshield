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

function devOnly() {
  if (!(process.env.APP_URL ?? "").startsWith("http://localhost")) throw new Error("Dev deployments only.");
}

async function deleteTransaction(ctx: MutationCtx, txId: Id<"transactions">) {
  for (const r of await ctx.db.query("termsVersions").withIndex("by_tx_version", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("txEvents").withIndex("by_tx_at", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("messages").withIndex("by_tx_at", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("deliveries").withIndex("by_tx", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
  for (const r of await ctx.db.query("disputes").withIndex("by_tx", (q) => q.eq("txId", txId)).collect()) await ctx.db.delete(r._id);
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
