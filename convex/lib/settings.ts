import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";

/** Platform settings with defaults (§3 timers, §10 tiers). Stored per key in `settings`. */
export const DEFAULT_SETTINGS = {
  "timers.inviteDays": 7,
  "timers.paymentWindowHours": 72,
  "timers.quoteMinutes": 15,
  "timers.defaultDeliveryDays": 7,
  "timers.disputeResponseHours": 72,
  "payments.overpayTolerancePct": 0.5,
  "queue.bulkReleaseMaxUsd": 500,
  // Account tiers (USD). Tier 1 is granted on KYC approval.
  "tiers.limits": {
    1: { perTx: 1_000, held: 2_000, monthly: 5_000 },
    2: { perTx: 10_000, held: 20_000, monthly: 50_000 },
    3: { perTx: 50_000, held: 100_000, monthly: 250_000 },
  } as Record<number, { perTx: number; held: number; monthly: number }>,
  "kill.pauseNewDeals": false,
  "kill.maintenance": false,
  "site.banner": null as null | { text: string; tone: "info" | "warning" },
  // Admin alerts (§11): empty list = every active admin's email.
  "alerts.adminEmails": [] as string[],
  "alerts.instantEmail": true,
  "alerts.dailyDigest": true,
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;

export async function getSetting<K extends SettingKey>(
  ctx: QueryCtx,
  key: K,
): Promise<(typeof DEFAULT_SETTINGS)[K]> {
  const row = await ctx.db
    .query("settings")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  return (row?.value ?? DEFAULT_SETTINGS[key]) as (typeof DEFAULT_SETTINGS)[K];
}

/** Maintenance mode freezes every deal action that moves a deal forward. */
export async function assertNotMaintenance(ctx: QueryCtx) {
  if (await getSetting(ctx, "kill.maintenance")) {
    throw new ConvexError({ code: "MAINTENANCE", message: "EscrowShield is in maintenance. Deal actions are paused for a short while. Please try again later." });
  }
}
