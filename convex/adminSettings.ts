import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { getSetting } from "./lib/settings";

/**
 * Kill switch (plan M5):
 *  - pauseNewDeals: no new deals can be sent or accepted; deals in progress continue.
 *  - maintenance: every deal action that moves money or delivery is refused, plus the pause.
 * Both show a banner in the app. Admin actions keep working in both modes.
 */
export const kill = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return {
      pauseNewDeals: !!(await getSetting(ctx, "kill.pauseNewDeals")),
      maintenance: !!(await getSetting(ctx, "kill.maintenance")),
    };
  },
});

export const setKill = mutation({
  args: { key: v.union(v.literal("kill.pauseNewDeals"), v.literal("kill.maintenance")), value: v.boolean(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const before = !!(await getSetting(ctx, a.key));
    if (before === a.value) return;
    const row = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", a.key))
      .unique();
    const now = Date.now();
    if (row) await ctx.db.patch(row._id, { value: a.value, updatedAt: now });
    else await ctx.db.insert("settings", { key: a.key, value: a.value, updatedAt: now });
    await audit(ctx, admin, { action: `settings.${a.key}`, entityType: "setting", entityId: a.key, before, after: a.value, reason });
  },
});
