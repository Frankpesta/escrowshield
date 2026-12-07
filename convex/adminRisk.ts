import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";
import { RISK_RULES, type RiskRule } from "./lib/risk";

/** Risk & watchlist module (spec §6.8 / §10, plan M6). */

export const events = query({
  args: { resolved: v.boolean(), limit: v.optional(v.number()) },
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    const rows = await ctx.db
      .query("riskEvents")
      .withIndex("by_resolved", (q) => q.eq("resolved", a.resolved))
      .order("desc")
      .take(Math.min(Math.max(a.limit ?? 100, 1), 500));
    const names = new Map<string, string>();
    const nameOf = async (id: Id<"users"> | undefined) => {
      if (!id) return null;
      if (!names.has(id)) names.set(id, (await ctx.db.get(id))?.username ?? "?");
      return names.get(id)!;
    };
    const sev = { high: 0, medium: 1, low: 2 } as const;
    const out = await Promise.all(
      rows.map(async (e) => {
        const tx = e.txId ? await ctx.db.get(e.txId) : null;
        return {
          id: e._id,
          rule: e.rule,
          label: RISK_RULES[e.rule as RiskRule]?.label ?? e.rule,
          severity: e.severity,
          details: e.details ?? null,
          user: e.userId ? { id: e.userId, username: await nameOf(e.userId) } : null,
          tx: tx ? { id: tx._id, ref: tx.ref, title: tx.title, status: tx.status } : null,
          resolvedBy: await nameOf(e.resolvedBy),
          resolvedAt: e.resolvedAt ?? null,
          note: e.resolutionNote ?? null,
          at: e.at,
        };
      }),
    );
    return a.resolved ? out : out.sort((x, y) => sev[x.severity] - sev[y.severity] || y.at - x.at);
  },
});

/** Clear a flag after review. A held deal still needs its hold released on the deal page. */
export const resolve = mutation({
  args: { id: v.id("riskEvents"), note: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const note = requireReason(a.note);
    const e = await ctx.db.get(a.id);
    if (!e) fail("NOT_FOUND", "Flag not found.");
    if (e.resolved) fail("INVALID_STATE", "This flag is already resolved.");
    await ctx.db.patch(e._id, { resolved: true, resolvedBy: admin.user._id, resolvedAt: Date.now(), resolutionNote: note });
    if (e.txId) {
      const tx = await ctx.db.get(e.txId);
      if (tx) await ctx.db.patch(tx._id, { flags: tx.flags.filter((f) => f !== `risk:${e.rule}`) });
    }
    await audit(ctx, admin, { action: "risk.resolve", entityType: "riskEvent", entityId: e._id, before: { rule: e.rule, severity: e.severity, txId: e.txId, userId: e.userId }, after: { resolved: true }, reason: note });
  },
});

export const watchlist = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("watchlist").order("desc").take(1000);
    return await Promise.all(rows.map(async (w) => ({ id: w._id, address: w.address, note: w.note, addedBy: (await ctx.db.get(w.addedBy))?.username ?? "?", at: w.at })));
  },
});

export const addWatch = mutation({
  args: { address: v.string(), note: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const address = a.address.trim();
    if (address.length < 10 || address.length > 200 || /\s/.test(address)) fail("INVALID", "Enter a single wallet address.");
    const note = requireReason(a.note, 3, 500);
    const dup = await ctx.db.query("watchlist").withIndex("by_address", (q) => q.eq("address", address)).first();
    if (dup) fail("DUPLICATE", "That address is already on the watchlist.");
    const id = await ctx.db.insert("watchlist", { address, note, addedBy: admin.user._id, at: Date.now() });
    await audit(ctx, admin, { action: "watchlist.add", entityType: "watchlist", entityId: id, after: { address }, reason: note });
  },
});

export const removeWatch = mutation({
  args: { id: v.id("watchlist"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const w = await ctx.db.get(a.id);
    if (!w) fail("NOT_FOUND", "Entry not found.");
    await ctx.db.delete(w._id);
    await audit(ctx, admin, { action: "watchlist.remove", entityType: "watchlist", entityId: w._id, before: { address: w.address, note: w.note }, reason });
  },
});
