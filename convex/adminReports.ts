import { query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireAdmin } from "./lib/auth";
import { formatUnits } from "./lib/money";
import { MONEY_STATUSES } from "./lib/transitions";

/**
 * Holdings report (plan M5). Two independent views of what the company wallets should hold
 * per asset, so a mismatch shows up:
 *  - ledger: every confirmed payment in, minus every settlement marked paid;
 *  - deals: for each deal still holding money, received minus what's already been paid out.
 * The admin compares both with the real wallet balance on the explorer.
 */
export const holdings = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const assets = await ctx.db.query("assets").collect();
    const report = [];
    for (const asset of assets.sort((a, b) => a.sortOrder - b.sortOrder)) {
      let inSum = 0n;
      let outSum = 0n;
      let entries = 0;
      for await (const l of ctx.db.query("holdingsLedger").withIndex("by_asset_at", (q) => q.eq("assetKey", asset.key))) {
        if (l.direction === "in") inSum += BigInt(l.amount);
        else outSum += BigInt(l.amount);
        entries++;
      }

      let heldInDeals = 0n;
      let deals = 0;
      const pendingOut = { count: 0, amount: 0n };
      for (const status of MONEY_STATUSES) {
        const txs = await ctx.db
          .query("transactions")
          .withIndex("by_status", (q) => q.eq("status", status))
          .collect();
        for (const tx of txs.filter((t) => t.assetKey === asset.key)) {
          const received = BigInt(tx.amountReceived ?? "0");
          if (received === 0n) continue;
          const rows = await ctx.db
            .query("settlements")
            .withIndex("by_tx_kind", (q) => q.eq("txId", tx._id))
            .collect();
          const paid = rows.filter((r) => r.status === "paid").reduce((s, r) => s + BigInt(r.amount), 0n);
          for (const r of rows.filter((r: Doc<"settlements">) => r.status === "pending")) {
            pendingOut.count++;
            pendingOut.amount += BigInt(r.amount);
          }
          heldInDeals += received - paid;
          deals++;
        }
      }
      // Fees earned on settled deals stay in the wallet too: received − paid out on closed deals.
      const ledgerBalance = inSum - outSum;
      if (entries === 0 && deals === 0) continue;
      report.push({
        assetKey: asset.key,
        symbol: asset.symbol,
        network: asset.network,
        receivingAddress: asset.receivingAddress,
        receivingAddressUrl: asset.explorerAddressUrl.replace("{address}", asset.receivingAddress),
        totalIn: formatUnits(inSum, asset.decimals),
        totalOut: formatUnits(outSum, asset.decimals),
        ledgerBalance: formatUnits(ledgerBalance, asset.decimals),
        heldForDeals: formatUnits(heldInDeals, asset.decimals),
        retained: formatUnits(ledgerBalance - heldInDeals, asset.decimals),
        openDeals: deals,
        pendingPayouts: { count: pendingOut.count, amount: formatUnits(pendingOut.amount, asset.decimals) },
        // Negative "retained" means more has been paid out than collected: investigate.
        mismatch: ledgerBalance < heldInDeals,
      });
    }
    return report;
  },
});

/** Counts for the admin overview and sidebar badges. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const count = async (status: Doc<"transactions">["status"]) => {
      const rows = await ctx.db
        .query("transactions")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(1000);
      return { n: rows.length, oldest: rows.reduce<number | null>((m, r) => (m === null || r.updatedAt < m ? r.updatedAt : m), null), rows };
    };
    const [submitted, underpaid, accepted, funded, delivered, disputed, held] = await Promise.all(
      (["payment_submitted", "underpaid", "accepted", "funded", "delivered", "disputed", "on_hold"] as const).map(count),
    );
    const refundsDue = [...funded.rows, ...delivered.rows].filter((t) => t.refundDue).length;
    const pendingSettlements = (
      await ctx.db
        .query("settlements")
        .withIndex("by_status", (q) => q.eq("status", "pending"))
        .take(1000)
    ).length;
    const kycPending = (
      await ctx.db
        .query("kycSubmissions")
        .withIndex("by_status", (q) => q.eq("status", "pending"))
        .take(1000)
    ).length;
    const kill = await ctx.db.query("settings").withIndex("by_key", (q) => q.eq("key", "kill.pauseNewDeals")).unique();
    const maint = await ctx.db.query("settings").withIndex("by_key", (q) => q.eq("key", "kill.maintenance")).unique();
    return {
      payments: { waiting: submitted.n, oldest: submitted.oldest, underpaid: underpaid.n },
      queue: { release: accepted.n, refunds: refundsDue, disputed: disputed.n, held: held.n, pendingSettlements, oldest: accepted.oldest },
      kycPending,
      activeDeals: funded.n + delivered.n,
      kill: { pauseNewDeals: !!kill?.value, maintenance: !!maint?.value },
      badges: { payments: submitted.n, queue: accepted.n + refundsDue + pendingSettlements, kyc: kycPending, disputes: disputed.n },
    };
  },
});
