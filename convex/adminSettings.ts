import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { fail, requireAdmin } from "./lib/auth";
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

// ───────────────────────── Editable platform settings (M7) ─────────────────────────

type TierLimits = Record<number, { perTx: number; held: number; monthly: number }>;
type Banner = null | { text: string; tone: "info" | "warning" };

const intIn = (n: number, min: number, max: number, what: string) => {
  if (!Number.isInteger(n) || n < min || n > max) fail("INVALID", `${what} must be a whole number from ${min} to ${max}.`);
  return n;
};

/**
 * Validates one setting value. Only settings the platform actually reads are editable here;
 * the kill switch has its own mutation and alerts live in adminAlerts.
 */
function validate(key: string, value: unknown): unknown {
  switch (key) {
    case "timers.inviteDays":
      return intIn(value as number, 1, 30, "Invite expiry");
    case "timers.paymentWindowHours":
      return intIn(value as number, 1, 168, "Payment window");
    case "payments.overpayTolerancePct": {
      const n = value as number;
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 5) fail("INVALID", "Overpay tolerance must be between 0% and 5%.");
      return Math.round(n * 100) / 100;
    }
    case "tiers.limits": {
      const v = value as TierLimits;
      const out: TierLimits = {};
      let prev = { perTx: 0, held: 0, monthly: 0 };
      for (const tier of [1, 2, 3]) {
        const l = v?.[tier];
        if (!l) fail("INVALID", `Tier ${tier} limits are missing.`);
        const row = {
          perTx: intIn(l.perTx, 1, 10_000_000, `Tier ${tier} per-deal limit`),
          held: intIn(l.held, 1, 10_000_000, `Tier ${tier} held limit`),
          monthly: intIn(l.monthly, 1, 100_000_000, `Tier ${tier} monthly limit`),
        };
        if (row.held < row.perTx) fail("INVALID", `Tier ${tier}: the held limit can't be below the per-deal limit.`);
        if (row.monthly < row.held) fail("INVALID", `Tier ${tier}: the monthly limit can't be below the held limit.`);
        if (row.perTx < prev.perTx || row.held < prev.held || row.monthly < prev.monthly) {
          fail("INVALID", `Tier ${tier} limits can't be lower than tier ${tier - 1}.`);
        }
        out[tier] = row;
        prev = row;
      }
      return out;
    }
    case "site.banner": {
      const b = value as Banner;
      if (b === null) return null;
      const text = typeof b?.text === "string" ? b.text.trim() : "";
      if (text.length < 5 || text.length > 200) fail("INVALID", "Banner text must be 5–200 characters.");
      if (b.tone !== "info" && b.tone !== "warning") fail("INVALID", "Choose a banner style.");
      return { text, tone: b.tone };
    }
    default:
      fail("INVALID", "That setting can't be edited here.");
  }
}

export const all = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return {
      inviteDays: await getSetting(ctx, "timers.inviteDays"),
      paymentWindowHours: await getSetting(ctx, "timers.paymentWindowHours"),
      overpayTolerancePct: await getSetting(ctx, "payments.overpayTolerancePct"),
      tierLimits: (await getSetting(ctx, "tiers.limits")) as TierLimits,
      banner: (await getSetting(ctx, "site.banner")) as Banner,
    };
  },
});

export const update = mutation({
  args: {
    key: v.union(
      v.literal("timers.inviteDays"),
      v.literal("timers.paymentWindowHours"),
      v.literal("payments.overpayTolerancePct"),
      v.literal("tiers.limits"),
      v.literal("site.banner"),
    ),
    value: v.any(),
    reason: v.string(),
  },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const value = validate(a.key, a.value);
    const row = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", a.key))
      .unique();
    const before = await getSetting(ctx, a.key);
    const now = Date.now();
    if (row) await ctx.db.patch(row._id, { value, updatedAt: now });
    else await ctx.db.insert("settings", { key: a.key, value, updatedAt: now });
    await audit(ctx, admin, { action: `settings.${a.key}`, entityType: "setting", entityId: a.key, before, after: value, reason });
  },
});
