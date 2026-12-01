import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Live USD prices for quotes and "≈ USD" estimates.
crons.interval("refresh prices", { minutes: 1 }, internal.prices.refresh, {});

export default crons;
