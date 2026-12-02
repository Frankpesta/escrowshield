import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Live USD prices for quotes and "≈ USD" estimates.
crons.interval("refresh prices", { minutes: 1 }, internal.prices.refresh, {});

// Deal timers: invite and payment expiry, 50%/90% reminders.
crons.interval("deal timers", { minutes: 5 }, internal.timers.sweep, {});

export default crons;
