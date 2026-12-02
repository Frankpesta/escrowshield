import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { fail } from "./lib/auth";
import { requireParty } from "./lib/txAccess";
import { ATTACHMENT_TYPES, TX_LIMITS } from "./lib/txRules";

/** Upload URL for a deal file (delivery proof, chat, evidence). Parties only. */
export const generateUploadUrl = mutation({
  args: { txId: v.id("transactions") },
  handler: async (ctx, { txId }) => {
    await requireParty(ctx, txId);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Register an uploaded file against the deal after checking its type and size. */
export const register = mutation({
  args: {
    txId: v.id("transactions"),
    storageId: v.id("_storage"),
    fileName: v.string(),
    purpose: v.union(v.literal("terms"), v.literal("delivery_proof"), v.literal("evidence"), v.literal("chat")),
  },
  handler: async (ctx, a) => {
    const p = await requireParty(ctx, a.txId);
    const meta = await ctx.db.system.get(a.storageId);
    const bad = !meta || !meta.contentType || !ATTACHMENT_TYPES.includes(meta.contentType) || meta.size > TX_LIMITS.files.maxBytes;
    if (bad) {
      if (meta) await ctx.storage.delete(a.storageId);
      fail("INVALID_FILE", "Files must be images, PDF, TXT or ZIP, up to 20 MB.");
    }
    const already = await ctx.db
      .query("attachments")
      .withIndex("by_tx_purpose", (q) => q.eq("txId", a.txId))
      .filter((q) => q.eq(q.field("storageId"), a.storageId))
      .first();
    if (already) fail("INVALID_FILE", "This file is already attached.");
    const name = a.fileName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120) || "file";
    return await ctx.db.insert("attachments", {
      txId: a.txId,
      uploaderId: p.user._id,
      storageId: a.storageId,
      fileName: name,
      mime: meta!.contentType!,
      size: meta!.size,
      purpose: a.purpose,
      at: Date.now(),
    });
  },
});
