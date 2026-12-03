import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { applyTransition, logEvent } from "./lib/transitions";
import { alertAdmins, notifyUser } from "./lib/notify";

/**
 * Deal timers (plan §2), run by a cron every 5 minutes:
 *  - invites / counter-offers time out → expired
 *  - the payment window closes with no "I've paid" → expired
 *  - reminders at 50% and 90% of the payment and delivery windows
 */
const BATCH = 200;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

async function remindOnce(ctx: MutationCtx, tx: Doc<"transactions">, key: string, send: () => Promise<void>) {
  if (tx.flags.includes(key)) return false;
  tx.flags = [...tx.flags, key];
  await ctx.db.patch(tx._id, { flags: tx.flags });
  await send();
  return true;
}

/** Fraction of a window [start, end] that has passed. */
export function elapsed(start: number, end: number, now: number) {
  return end > start ? (now - start) / (end - start) : 1;
}

/** Highest reminder threshold reached (0.9 before 0.5), so one sweep never sends both. */
function threshold(done: number): "90" | "50" | null {
  return done >= 0.9 ? "90" : done >= 0.5 ? "50" : null;
}

export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    let expired = 0;
    let reminders = 0;

    for (const status of ["pending_acceptance", "negotiating"] as const) {
      const rows = await ctx.db
        .query("transactions")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(BATCH);
      for (const tx of rows) {
        if (!tx.inviteExpiresAt || tx.inviteExpiresAt >= now) continue;
        await applyTransition(ctx, tx, "expire_invite", { actor: "system" }, { patch: { inviteTokenHash: undefined } });
        for (const id of [tx.buyerId, tx.sellerId]) {
          await notifyUser(ctx, id, {
            type: "deal_expired",
            title: `Deal expired: ${tx.title}`,
            body: "Nobody responded to the latest terms in time, so the deal expired.",
            txId: tx._id,
          });
        }
        expired++;
      }
    }

    const awaiting = await ctx.db
      .query("transactions")
      .withIndex("by_status", (q) => q.eq("status", "awaiting_payment"))
      .take(BATCH);
    for (const tx of awaiting) {
      if (!tx.paymentDeadline) continue;
      if (tx.paymentDeadline < now) {
        await applyTransition(ctx, tx, "expire_payment", { actor: "system" });
        for (const id of [tx.buyerId, tx.sellerId]) {
          await notifyUser(ctx, id, {
            type: "deal_expired",
            title: `Payment window closed: ${tx.title}`,
            body: "The payment window ended without a payment, so the deal expired. If you did pay, contact support with your transaction hash.",
            txId: tx._id,
          });
        }
        expired++;
        continue;
      }
      // Window length is derived from the lock event time when available.
      const lockedAt = (
        await ctx.db
          .query("txEvents")
          .withIndex("by_tx_at", (q) => q.eq("txId", tx._id))
          .filter((q) => q.eq(q.field("type"), "accept_terms"))
          .first()
      )?.at;
      const t = threshold(elapsed(lockedAt ?? tx.paymentDeadline - 72 * HOUR, tx.paymentDeadline, now));
      if (t) {
        const sent = await remindOnce(ctx, tx, `remind:payment:${t}`, () =>
          notifyUser(ctx, tx.buyerId, {
            type: "payment_reminder",
            title: `Reminder: pay for "${tx.title}"`,
            body: `The payment window closes on ${new Date(tx.paymentDeadline!).toUTCString()}.`,
            txId: tx._id,
          }),
        );
        if (sent) reminders++;
      }
    }

    const funded = await ctx.db
      .query("transactions")
      .withIndex("by_status", (q) => q.eq("status", "funded"))
      .take(BATCH);
    for (const tx of funded) {
      if (!tx.deliveryDeadline) continue;
      const done = elapsed(tx.deliveryDeadline - tx.deliveryWindowDays * DAY, tx.deliveryDeadline, now);
      if (done >= 1) {
        const sent = await remindOnce(ctx, tx, "remind:delivery:over", () =>
          notifyUser(ctx, tx.buyerId, {
            type: "delivery_overdue",
            title: `Delivery overdue: ${tx.title}`,
            body: "The seller's delivery window has ended. You can keep waiting, or cancel and get a refund.",
            txId: tx._id,
          }),
        );
        if (sent) reminders++;
        continue;
      }
      const t = threshold(done);
      if (t) {
        const sent = await remindOnce(ctx, tx, `remind:delivery:${t}`, () =>
          notifyUser(ctx, tx.sellerId, {
            type: "delivery_reminder",
            title: `Reminder: deliver "${tx.title}"`,
            body: `Please deliver before ${new Date(tx.deliveryDeadline!).toUTCString()}.`,
            txId: tx._id,
          }),
        );
        if (sent) reminders++;
      }
    }
    // Dispute responses past their deadline go back to the admin, who may decide on the evidence so far.
    let overdue = 0;
    for (const status of ["awaiting_buyer", "awaiting_seller"] as const) {
      const rows = await ctx.db
        .query("disputes")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(BATCH);
      for (const d of rows) {
        if (!d.responseDeadline || d.responseDeadline >= now) continue;
        await ctx.db.patch(d._id, { status: "open" });
        await logEvent(ctx, d.txId, "dispute_response_overdue", { actor: "system" }, { from: status.replace("awaiting_", "") });
        const tx = await ctx.db.get(d.txId);
        await notifyUser(ctx, status === "awaiting_buyer" ? tx?.buyerId : tx?.sellerId, {
          type: "dispute_overdue",
          title: `Response deadline passed: ${tx?.title ?? "your dispute"}`,
          body: "We didn't receive your response in time. Our team may now decide on the evidence submitted so far. You can still add evidence until a decision is made.",
          txId: d.txId,
        });
        await alertAdmins(ctx, {
          kind: "dispute_overdue",
          title: `Dispute response overdue: ${tx?.ref ?? "deal"}`,
          body: `The ${status.replace("awaiting_", "")} didn't respond before the deadline. The dispute can now be decided.`,
          link: "/admin/disputes",
          txId: d.txId,
        });
        overdue++;
      }
    }
    return { expired, reminders, overdue };
  },
});
