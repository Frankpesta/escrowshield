import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, requireKyc } from "./lib/auth";
import { notifyUser } from "./lib/notify";
import { logEvent } from "./lib/transitions";
import { requireParty, roleOf, type Role } from "./lib/txAccess";
import { TX_LIMITS } from "./lib/txRules";
import { rateLimit } from "./lib/rateLimit";

/**
 * Disputes, the parties' side (plan M6): the dispute thread on a deal, adding evidence or
 * a response, and the list on /app/disputes. Admins decide in adminDisputes.ts.
 */

export const EVIDENCE = { min: 5, max: 5000 } as const;

/** What the dispute's status means for one party. */
export function statusFor(d: Doc<"disputes">, role: Role): { key: "under_review" | "your_turn" | "their_turn" | "deciding" | "resolved"; label: string } {
  if (d.status === "resolved") return { key: "resolved", label: "Resolved" };
  if (d.status === "deciding") return { key: "deciding", label: "Decided, payment being sent" };
  if (d.status === `awaiting_${role}`) return { key: "your_turn", label: "Awaiting your response" };
  if (d.status === "awaiting_buyer" || d.status === "awaiting_seller") return { key: "their_turn", label: "Waiting for the other party" };
  return { key: "under_review", label: "Under review" };
}

async function latestDispute(ctx: QueryCtx, txId: Id<"transactions">) {
  return await ctx.db
    .query("disputes")
    .withIndex("by_tx", (q) => q.eq("txId", txId))
    .order("desc")
    .first();
}

/** The dispute thread on a deal: claim, evidence from both sides and admin requests. */
export const forTx = query({
  args: { txId: v.id("transactions") },
  handler: async (ctx, { txId }) => {
    const p = await requireParty(ctx, txId);
    const d = await latestDispute(ctx, txId);
    if (!d) return null;
    const rows = await ctx.db
      .query("disputeEvidence")
      .withIndex("by_dispute", (q) => q.eq("disputeId", d._id))
      .collect();
    const evidence = [];
    for (const e of rows) {
      const files = [];
      for (const aid of e.attachmentIds) {
        const f = await ctx.db.get(aid);
        if (f) files.push({ id: f._id, fileName: f.fileName, mime: f.mime, size: f.size, url: await ctx.storage.getUrl(f.storageId) });
      }
      const who = e.submitterType === "admin" ? "admin" : e.submittedBy === p.user._id ? "you" : "them";
      evidence.push({ id: e._id, who, text: e.text, files, at: e.at });
    }
    const status = statusFor(d, p.role);
    return {
      id: d._id,
      reason: d.reason,
      description: d.description,
      openedByMe: d.openedBy === p.user._id,
      openedAt: d.openedAt,
      status: status.key,
      statusLabel: status.label,
      responseDeadline: d.status === `awaiting_${p.role}` ? (d.responseDeadline ?? null) : null,
      outcome: d.outcome ?? null,
      publicReason: d.publicReason ?? null,
      canAddEvidence: d.status !== "resolved" && d.status !== "deciding",
      evidence,
    };
  },
});

/** Add evidence, or respond to an admin's request for information. */
export const addEvidence = mutation({
  args: { txId: v.id("transactions"), text: v.string(), attachmentIds: v.array(v.id("attachments")) },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    await rateLimit(ctx, "evidence", p.user._id);
    const d = await latestDispute(ctx, a.txId);
    if (!d) fail("NOT_FOUND", "There's no dispute on this deal.");
    if (d.status === "resolved" || d.status === "deciding") fail("INVALID_STATE", "This dispute has been decided, so it no longer takes evidence.");
    const text = a.text.trim();
    if (text.length < EVIDENCE.min || text.length > EVIDENCE.max) fail("INVALID", `Write ${EVIDENCE.min}–${EVIDENCE.max.toLocaleString("en-US")} characters.`);
    if (a.attachmentIds.length > TX_LIMITS.files.maxPerUpload) fail("INVALID", `Attach at most ${TX_LIMITS.files.maxPerUpload} files.`);
    for (const id of a.attachmentIds) {
      const f = await ctx.db.get(id);
      if (!f || f.txId !== a.txId || f.uploaderId !== p.user._id || f.purpose !== "evidence") fail("INVALID_FILE", "One of the files isn't valid. Upload it again.");
    }
    const now = Date.now();
    await ctx.db.insert("disputeEvidence", { disputeId: d._id, submittedBy: p.user._id, submitterType: "user", text, attachmentIds: a.attachmentIds, at: now });
    const answered = d.status === `awaiting_${p.role}`;
    if (answered) await ctx.db.patch(d._id, { status: "open", responseDeadline: undefined });
    await logEvent(ctx, a.txId, answered ? "dispute_response" : "dispute_evidence", { actor: "user", userId: p.user._id }, { files: a.attachmentIds.length });
    await notifyUser(ctx, p.otherId, {
      type: "dispute_evidence",
      title: `New dispute evidence: ${p.tx.title}`,
      body: `@${p.user.username} added evidence to the dispute.`,
      txId: a.txId,
      email: false,
    });
  },
});

/** The caller's disputes, newest first (/app/disputes). */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireKyc(ctx);
    const deals = [
      ...(await ctx.db.query("transactions").withIndex("by_buyer_status", (q) => q.eq("buyerId", user._id)).take(1000)),
      ...(await ctx.db.query("transactions").withIndex("by_seller_status", (q) => q.eq("sellerId", user._id)).take(1000)),
    ];
    const out = [];
    for (const tx of deals) {
      const role = roleOf(tx, user._id);
      if (!role) continue;
      for (const d of await ctx.db.query("disputes").withIndex("by_tx", (q) => q.eq("txId", tx._id)).collect()) {
        const s = statusFor(d, role);
        out.push({
          id: d._id,
          txId: tx._id,
          ref: tx.ref,
          title: tx.title,
          role,
          reason: d.reason,
          status: s.key,
          statusLabel: s.label,
          outcome: d.outcome ?? null,
          openedByMe: d.openedBy === user._id,
          openedAt: d.openedAt,
          responseDeadline: s.key === "your_turn" ? (d.responseDeadline ?? null) : null,
          resolvedAt: d.resolvedAt ?? null,
        });
      }
    }
    return out.sort((a, b) => b.openedAt - a.openedAt);
  },
});
