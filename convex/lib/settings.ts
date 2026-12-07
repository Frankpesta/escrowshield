import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";

/** Platform settings with defaults (§3 timers). Stored per key in `settings`. */
export const DEFAULT_SETTINGS = {
  "timers.inviteDays": 7,
  "timers.paymentWindowHours": 72,
  "timers.quoteMinutes": 15,
  "timers.defaultDeliveryDays": 7,
  "timers.disputeResponseHours": 72,
  "payments.overpayTolerancePct": 0.5,
  "queue.bulkReleaseMaxUsd": 500,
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
    throw new ConvexError({ code: "MAINTENANCE", message: "Es-crow is in maintenance. Deal actions are paused for a short while. Please try again later." });
  }
}
