import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

async function load(ctx: QueryCtx, key: string): Promise<Doc<"authThrottle"> | null> {
  return await ctx.db
    .query("authThrottle")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
}

/** Current count inside the active window (0 if the window has passed). */
export async function countIn(ctx: QueryCtx, key: string, windowMs: number, now = Date.now()) {
  const row = await load(ctx, key);
  if (!row || now - row.windowStart > windowMs) return 0;
  return row.failures;
}

export async function lockedUntil(ctx: QueryCtx, key: string, now = Date.now()) {
  const row = await load(ctx, key);
  return row?.lockedUntil && row.lockedUntil > now ? row.lockedUntil : null;
}

/** Increment the counter for `key` in a fixed window; returns the new count. */
export async function hit(ctx: MutationCtx, key: string, windowMs: number, now = Date.now()) {
  const row = await load(ctx, key);
  if (!row) {
    await ctx.db.insert("authThrottle", { key, failures: 1, windowStart: now, lockCount: 0 });
    return 1;
  }
  if (now - row.windowStart > windowMs) {
    await ctx.db.patch(row._id, { failures: 1, windowStart: now });
    return 1;
  }
  await ctx.db.patch(row._id, { failures: row.failures + 1 });
  return row.failures + 1;
}

/**
 * Rate limit: consume one unit; returns false when `max` is already reached in the window.
 */
export async function consume(ctx: MutationCtx, key: string, max: number, windowMs: number, now = Date.now()) {
  const count = await countIn(ctx, key, windowMs, now);
  if (count >= max) return false;
  await hit(ctx, key, windowMs, now);
  return true;
}

/** Lock a key; with `doubling`, each successive lock doubles (capped at maxMs). Returns the lock length. */
export async function lock(
  ctx: MutationCtx,
  key: string,
  baseMs: number,
  opts: { doubling?: boolean; maxMs?: number } = {},
  now = Date.now(),
) {
  const row = await load(ctx, key);
  const lockCount = (row?.lockCount ?? 0) + 1;
  const ms = opts.doubling ? Math.min(baseMs * 2 ** (lockCount - 1), opts.maxMs ?? Infinity) : baseMs;
  if (row) {
    await ctx.db.patch(row._id, { lockedUntil: now + ms, lockCount, failures: 0, windowStart: now });
  } else {
    await ctx.db.insert("authThrottle", { key, failures: 0, windowStart: now, lockedUntil: now + ms, lockCount });
  }
  return ms;
}

export async function reset(ctx: MutationCtx, key: string) {
  const row = await load(ctx, key);
  if (row) await ctx.db.patch(row._id, { failures: 0, windowStart: Date.now() });
}
