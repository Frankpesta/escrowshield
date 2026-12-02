import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./lib/auth";

/**
 * Audit log viewer and CSV export source (plan M5). Rows are filtered by time range on the
 * index, then by action prefix / entity / actor in memory. Export is capped at 5,000 rows.
 */
export const list = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    action: v.optional(v.string()),
    entityType: v.optional(v.string()),
    entityId: v.optional(v.string()),
    actorId: v.optional(v.id("users")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    const limit = Math.min(Math.max(a.limit ?? 100, 1), 5000);
    const action = a.action?.trim().toLowerCase();
    const matches = (r: { action: string; entityType: string; entityId?: string; actorId?: Id<"users"> }) =>
      (!action || r.action.toLowerCase().startsWith(action)) &&
      (!a.entityType || r.entityType === a.entityType) &&
      (!a.entityId || r.entityId === a.entityId) &&
      (!a.actorId || r.actorId === a.actorId);

    const out = [];
    const q = ctx.db
      .query("auditLog")
      .withIndex("by_at", (x) => {
        const lower = a.from !== undefined ? x.gte("at", a.from) : x;
        return a.to !== undefined ? lower.lte("at", a.to) : lower;
      })
      .order("desc");
    let scanned = 0;
    for await (const r of q) {
      if (++scanned > 20_000) break;
      if (!matches(r)) continue;
      out.push(r);
      if (out.length >= limit) break;
    }

    const names = new Map<string, string>();
    const rows = [];
    for (const r of out) {
      let actor = r.actorType === "system" ? "system" : null;
      if (r.actorId) {
        if (!names.has(r.actorId)) names.set(r.actorId, (await ctx.db.get(r.actorId))?.username ?? "?");
        actor = names.get(r.actorId)!;
      }
      rows.push({
        id: r._id,
        at: r.at,
        actorType: r.actorType,
        actor,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId ?? null,
        reason: r.reason ?? null,
        ip: r.ip ?? null,
        before: r.before ?? null,
        after: r.after ?? null,
      });
    }
    return { rows, truncated: out.length >= limit };
  },
});

/** Distinct action names seen recently, for the filter dropdown. */
export const actions = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const recent = await ctx.db.query("auditLog").withIndex("by_at").order("desc").take(2000);
    return [...new Set(recent.map((r) => r.action))].sort();
  },
});
