import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "./auth";

/**
 * In-app balances (money model v3). Every change goes through `adjust`, which writes one
 * insert-only `balanceEntries` row and updates the `balances` row in the same transaction,
 * so the balance always equals the sum of its entries. Amounts are base units (BigInt).
 */

type EntryKind = Doc<"balanceEntries">["kind"];

export async function balanceRow(ctx: QueryCtx, userId: Id<"users">, assetKey: string) {
  return await ctx.db
    .query("balances")
    .withIndex("by_user_asset", (q) => q.eq("userId", userId).eq("assetKey", assetKey))
    .unique();
}

/**
 * Change a user's balance.
 * @param available signed change to the withdrawable amount
 * @param pending signed change to the amount locked by requested withdrawals
 */
export async function adjust(
  ctx: MutationCtx,
  a: {
    userId: Id<"users">;
    assetKey: string;
    available: bigint;
    pending?: bigint;
    kind: EntryKind;
    txId?: Id<"transactions">;
    settlementId?: Id<"settlements">;
    withdrawalId?: Id<"withdrawals">;
    note?: string;
    adminId?: Id<"users">;
  },
) {
  const now = Date.now();
  const row = await balanceRow(ctx, a.userId, a.assetKey);
  const available = BigInt(row?.available ?? "0") + a.available;
  const pending = BigInt(row?.pending ?? "0") + (a.pending ?? 0n);
  // Never negative: callers check first, so this only trips on a bug.
  if (available < 0n || pending < 0n) fail("INSUFFICIENT_BALANCE", "There isn't enough balance for that.");
  if (row) await ctx.db.patch(row._id, { available: available.toString(), pending: pending.toString(), updatedAt: now });
  else await ctx.db.insert("balances", { userId: a.userId, assetKey: a.assetKey, available: available.toString(), pending: pending.toString(), updatedAt: now });
  await ctx.db.insert("balanceEntries", {
    userId: a.userId,
    assetKey: a.assetKey,
    amount: a.available.toString(),
    kind: a.kind,
    txId: a.txId,
    settlementId: a.settlementId,
    withdrawalId: a.withdrawalId,
    note: a.note,
    adminId: a.adminId,
    at: now,
  });
}

/** Total of every user's balances for one asset (available + pending), for the holdings report. */
export async function totalBalances(ctx: QueryCtx, assetKey: string): Promise<bigint> {
  let total = 0n;
  for await (const b of ctx.db.query("balances")) {
    if (b.assetKey === assetKey) total += BigInt(b.available) + BigInt(b.pending);
  }
  return total;
}

/** True when the user holds anything (available or pending) in any asset. */
export async function hasAnyBalance(ctx: QueryCtx, userId: Id<"users">): Promise<boolean> {
  const rows = await ctx.db
    .query("balances")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  return rows.some((b) => BigInt(b.available) > 0n || BigInt(b.pending) > 0n);
}
