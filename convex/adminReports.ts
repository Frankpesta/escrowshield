import { v } from "convex/values";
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
    const disputesWaiting = (
      await ctx.db
        .query("disputes")
        .withIndex("by_status", (q) => q.eq("status", "open"))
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
      badges: { payments: submitted.n, queue: accepted.n + refundsDue + pendingSettlements, kyc: kycPending, disputes: disputesWaiting },
    };
  },
});

const DAY_MS = 86_400_000;
/** Live pipeline order for the "deals by status" bars. */
const PIPELINE: Doc<"transactions">["status"][] = [
  "pending_acceptance",
  "negotiating",
  "awaiting_payment",
  "payment_submitted",
  "underpaid",
  "funded",
  "delivered",
  "accepted",
  "disputed",
  "on_hold",
];
/** Timeline events too noisy for the admin activity feed. */
const QUIET_EVENTS = new Set(["quote"]);

/**
 * Admin overview dashboard: KPIs with the previous period for deltas, funded volume per
 * day, the live pipeline, newest deals and recent activity. Days are bucketed in the
 * admin's own time zone (`tzOffsetMinutes` = minutes ahead of UTC, e.g. 60 for Lagos).
 */
export const dashboard = query({
  args: { days: v.union(v.literal(7), v.literal(30), v.literal(90)), tzOffsetMinutes: v.number() },
  handler: async (ctx, { days, tzOffsetMinutes }) => {
    await requireAdmin(ctx);
    const tz = Math.max(-14 * 60, Math.min(14 * 60, Math.round(tzOffsetMinutes))) * 60_000;
    const now = Date.now();
    const todayStart = Math.floor((now + tz) / DAY_MS) * DAY_MS - tz;
    const start = todayStart - (days - 1) * DAY_MS;
    const prevStart = start - days * DAY_MS;
    const dayIndex = (at: number) => Math.floor((at - start) / DAY_MS);

    const series = Array.from({ length: days }, (_, i) => ({ day: start + i * DAY_MS, fundedUsdCents: 0, fundedCount: 0 }));
    const cur = { fundedUsdCents: 0, feesUsdCents: 0, started: 0, settled: 0 };
    const prev = { fundedUsdCents: 0, feesUsdCents: 0, started: 0, settled: 0 };

    // Walk timeline events newest-first until we're past the previous period.
    const txCache = new Map<string, Doc<"transactions"> | null>();
    const txOf = async (id: Doc<"txEvents">["txId"]) => {
      if (!txCache.has(id)) txCache.set(id, await ctx.db.get(id));
      return txCache.get(id)!;
    };
    let scanned = 0;
    for await (const e of ctx.db.query("txEvents").order("desc")) {
      if (e.at < prevStart || ++scanned > 50_000) break;
      if (!["payment_confirmed", "send", "mark_released", "mark_refunded"].includes(e.type)) continue;
      const bucket = e.at >= start ? cur : prev;
      const tx = await txOf(e.txId);
      if (!tx) continue;
      if (e.type === "send") bucket.started++;
      if (e.type === "payment_confirmed") {
        bucket.fundedUsdCents += tx.priceUsdCents;
        if (bucket === cur) {
          const s = series[dayIndex(e.at)];
          if (s) {
            s.fundedUsdCents += tx.priceUsdCents;
            s.fundedCount++;
          }
        }
      }
      if (e.type === "mark_released" || e.type === "mark_refunded") {
        bucket.settled++;
        // The platform keeps its fee on releases and splits; a full refund returns it.
        if (e.type === "mark_released") bucket.feesUsdCents += tx.feeUsdCents;
      }
    }

    // Live pipeline and money currently in escrow (USD value at deal price + buyer fee).
    const pipeline = [];
    let heldUsdCents = 0;
    for (const status of PIPELINE) {
      const rows = await ctx.db
        .query("transactions")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(5000);
      pipeline.push({ status, count: rows.length });
      if (MONEY_STATUSES.includes(status) && status !== "payment_submitted") {
        for (const t of rows) if (t.amountReceived) heldUsdCents += t.priceUsdCents + t.buyerFeeUsdCents;
      }
    }

    // Newest deals (drafts are private to their creator, so they're left out).
    const recent = [];
    for await (const t of ctx.db.query("transactions").order("desc")) {
      if (t.status === "draft") continue;
      recent.push(t);
      if (recent.length >= 8) break;
    }
    const names = new Map<string, string>();
    const nameOf = async (id: Doc<"users">["_id"] | undefined) => {
      if (!id) return null;
      if (!names.has(id)) names.set(id, (await ctx.db.get(id))?.username ?? "?");
      return names.get(id)!;
    };

    const activity = [];
    for await (const e of ctx.db.query("txEvents").order("desc")) {
      if (QUIET_EVENTS.has(e.type)) continue;
      const tx = await txOf(e.txId);
      if (!tx || tx.status === "draft") continue;
      activity.push({
        id: e._id,
        type: e.type,
        to: e.toStatus ?? null,
        actorType: e.actorType,
        actor: await nameOf(e.actorId),
        tx: { id: tx._id, ref: tx.ref, title: tx.title },
        at: e.at,
      });
      if (activity.length >= 12) break;
    }

    return {
      range: { days, start, end: now },
      kpis: { current: cur, previous: prev, heldUsdCents },
      series,
      pipeline,
      recent: await Promise.all(
        recent.map(async (t) => ({
          id: t._id,
          ref: t.ref,
          title: t.title,
          status: t.status,
          priceUsdCents: t.priceUsdCents,
          assetKey: t.assetKey,
          seller: await nameOf(t.sellerId),
          buyer: await nameOf(t.buyerId),
          createdAt: t._creationTime,
        })),
      ),
      activity,
    };
  },
});
