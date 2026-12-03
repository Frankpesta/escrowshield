import { query } from "./_generated/server";
import { getSetting } from "./lib/settings";

/** Public platform state for the app banner (kill switch). No auth needed; nothing sensitive. */
export const status = query({
  args: {},
  handler: async (ctx) => ({
    pauseNewDeals: !!(await getSetting(ctx, "kill.pauseNewDeals")),
    maintenance: !!(await getSetting(ctx, "kill.maintenance")),
    banner: (await getSetting(ctx, "site.banner")) as null | { text: string; tone: "info" | "warning" },
  }),
});
