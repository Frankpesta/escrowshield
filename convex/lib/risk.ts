import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { limitsFor } from "./tiers";
import { applyTransition, canTransition } from "./transitions";
import { alertAdmins } from "./notify";

/**
 * Risk rules (spec §10, plan M6). Each hit writes one `riskEvents` row (deduplicated
 * while unresolved). A HIGH event puts the deal on hold as soon as it holds money, and
 * keeps it there until an admin clears the flag and releases the hold.
 */

export type Severity = "low" | "medium" | "high";
export const RISK_RULES = {
  shared_address: { severity: "high", label: "Buyer and seller share a wallet address" },
  shared_ip: { severity: "high", label: "Buyer and seller signed in from the same IP" },
  shared_device: { severity: "high", label: "Buyer and seller used the same device" },
  watchlist_address: { severity: "high", label: "Address on the internal watchlist" },
  new_account_large_deal: { severity: "medium", label: "New account with a large deal" },
  repeated_cancellations: { severity: "medium", label: "More than 3 cancellations after funding in 30 days" },
  overpayment: { severity: "low", label: "Overpayment above tolerance" },
  partial_deposits: { severity: "low", label: "Several partial deposits" },
} as const satisfies Record<string, { severity: Severity; label: string }>;
export type RiskRule = keyof typeof RISK_RULES;

const DAY = 86_400_000;
const HOLD_REASON = "Automatic hold: a high-risk flag needs an admin review.";

/** Loopback and private ranges are shared by everyone behind a proxy or on a dev machine. */
export function isComparableIp(ip: string | undefined): ip is string {
  if (!ip) return false;
  return !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fc|fd|fe80:)/i.test(ip);
}
const sameAddress = (a: string | undefined, b: string | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export async function raiseRisk(
  ctx: MutationCtx,
  rule: RiskRule,
  target: { txId?: Id<"transactions">; userId?: Id<"users"> },
  details?: Record<string, unknown>,
): Promise<boolean> {
  const severity = RISK_RULES[rule].severity;
  const existing = target.txId
    ? await ctx.db.query("riskEvents").withIndex("by_tx", (q) => q.eq("txId", target.txId)).collect()
    : target.userId
      ? await ctx.db.query("riskEvents").withIndex("by_user", (q) => q.eq("userId", target.userId)).collect()
      : [];
  if (existing.some((e) => !e.resolved && e.rule === rule && e.userId === target.userId && e.txId === target.txId)) return false;
  await ctx.db.insert("riskEvents", { ...target, rule, severity, details, resolved: false, at: Date.now() });
  if (severity === "high") {
    const tx = target.txId ? await ctx.db.get(target.txId) : null;
    await alertAdmins(ctx, {
      kind: "risk_high",
      title: `High-risk flag${tx ? `: ${tx.ref}` : ""}`,
      body: `Rule "${RISK_RULES[rule].label}" was triggered${tx ? ` on "${tx.title}"` : ""}. Review it in Risk & watchlist.`,
      link: "/admin/risk",
      txId: target.txId,
    });
  }
  if (target.txId) {
    const tx = await ctx.db.get(target.txId);
    if (tx && !tx.flags.includes(`risk:${rule}`)) await ctx.db.patch(tx._id, { flags: [...tx.flags, `risk:${rule}`] });
    if (severity === "high") await holdIfHighRisk(ctx, target.txId);
  }
  return true;
}

export async function openHighRisk(ctx: QueryCtx, txId: Id<"transactions">) {
  const rows = await ctx.db.query("riskEvents").withIndex("by_tx", (q) => q.eq("txId", txId)).collect();
  return rows.filter((e) => !e.resolved && e.severity === "high");
}

/** Hold the deal now if it holds money and has an open high-risk flag. */
export async function holdIfHighRisk(ctx: MutationCtx, txId: Id<"transactions">): Promise<boolean> {
  const tx = await ctx.db.get(txId);
  if (!tx || !canTransition("hold", tx.status)) return false;
  if (!(await openHighRisk(ctx, txId)).length) return false;
  await applyTransition(ctx, tx, "hold", { actor: "system" }, { patch: { holdReason: HOLD_REASON }, data: { reason: HOLD_REASON } });
  return true;
}

async function recentSessions(ctx: QueryCtx, userId: Id<"users">, since: number) {
  return await ctx.db
    .query("sessionsLog")
    .withIndex("by_user_at", (q) => q.eq("userId", userId).gte("at", since))
    .filter((q) => q.eq(q.field("event"), "login"))
    .take(500);
}

async function onWatchlist(ctx: QueryCtx, address: string | undefined) {
  if (!address) return false;
  const hit = await ctx.db.query("watchlist").withIndex("by_address", (q) => q.eq("address", address.trim())).first();
  return !!hit;
}

/** Self-dealing, watchlist and new-account checks, run when the terms lock. */
export async function checksAtLock(ctx: MutationCtx, tx: Doc<"transactions">) {
  const { buyerId, sellerId } = tx;
  if (!buyerId || !sellerId) return;
  const now = Date.now();

  // Shared wallet: the same address on both sides, or one side's address saved by the other.
  let shared = sameAddress(tx.sellerPayoutAddress, tx.buyerRefundAddress);
  for (const [addr, otherId] of [
    [tx.sellerPayoutAddress, buyerId],
    [tx.buyerRefundAddress, sellerId],
  ] as const) {
    if (shared || !addr) continue;
    const saved = await ctx.db.query("payoutWallets").withIndex("by_address", (q) => q.eq("address", addr.trim())).collect();
    shared = saved.some((w) => w.userId === otherId && w.status === "active");
  }
  if (shared) await raiseRisk(ctx, "shared_address", { txId: tx._id }, { sellerPayout: tx.sellerPayoutAddress, buyerRefund: tx.buyerRefundAddress });

  // Shared sign-in IP or device in the last 30 days.
  const [bs, ss] = await Promise.all([recentSessions(ctx, buyerId, now - 30 * DAY), recentSessions(ctx, sellerId, now - 30 * DAY)]);
  const ips = new Set(bs.map((s) => s.ip).filter(isComparableIp));
  const sharedIps = [...new Set(ss.map((s) => s.ip).filter(isComparableIp))].filter((ip) => ips.has(ip));
  if (sharedIps.length) await raiseRisk(ctx, "shared_ip", { txId: tx._id }, { ips: sharedIps.slice(0, 5) });
  const devices = new Set(bs.map((s) => s.deviceId).filter(Boolean));
  if (ss.some((s) => s.deviceId && devices.has(s.deviceId))) await raiseRisk(ctx, "shared_device", { txId: tx._id });

  for (const addr of [tx.sellerPayoutAddress, tx.buyerRefundAddress, tx.swapDetails?.buyerReceivingAddress]) {
    if (await onWatchlist(ctx, addr)) await raiseRisk(ctx, "watchlist_address", { txId: tx._id }, { address: addr });
  }

  // New account (under 7 days) with a deal over half of its per-deal limit.
  for (const id of [buyerId, sellerId]) {
    const u = await ctx.db.get(id);
    if (!u || now - u._creationTime >= 7 * DAY) continue;
    const limits = await limitsFor(ctx, u);
    if (limits && tx.priceUsdCents > limits.perTx * 50) {
      await raiseRisk(ctx, "new_account_large_deal", { txId: tx._id, userId: id }, { priceUsdCents: tx.priceUsdCents, perTxUsd: limits.perTx });
    }
  }
}

/** A buyer cancelled after funding: flag either party with more than 3 such deals in 30 days. */
export async function checkCancellations(ctx: MutationCtx, tx: Doc<"transactions">) {
  const since = Date.now() - 30 * DAY;
  for (const id of [tx.buyerId, tx.sellerId]) {
    if (!id) continue;
    let n = 0;
    for (const idx of ["by_buyer_status", "by_seller_status"] as const) {
      const rows = await ctx.db
        .query("transactions")
        .withIndex(idx, (q) => (idx === "by_buyer_status" ? q.eq("buyerId", id) : q.eq("sellerId", id)))
        .collect();
      n += rows.filter((t) => t.cancelRequest && t.cancelRequest.at >= since).length;
    }
    if (n > 3) await raiseRisk(ctx, "repeated_cancellations", { userId: id, txId: tx._id }, { count: n });
  }
}

/** Saving a payout wallet that's on the watchlist flags the user (silently). */
export async function checkWalletAddress(ctx: MutationCtx, userId: Id<"users">, address: string) {
  if (await onWatchlist(ctx, address)) await raiseRisk(ctx, "watchlist_address", { userId }, { address, source: "payout_wallet" });
}
