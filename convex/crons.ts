import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Live USD prices for quotes and "≈ USD" estimates.
crons.interval("refresh prices", { minutes: 1 }, internal.prices.refresh, {});

// Deal timers: invite and payment expiry, 50%/90% reminders.
crons.interval("deal timers", { minutes: 5 }, internal.timers.sweep, {});

// Admin daily digest (§11): queue counts emailed to the alert list at 07:00 UTC.
crons.daily("admin daily digest", { hourUTC: 7, minuteUTC: 0 }, internal.notifications.dailyDigest, {});

export default crons;
