import { v } from "convex/values";
import { internalAction, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";

/**
 * Sends a transactional email through Resend when RESEND_API_KEY is set.
 * Without it (local dev), the email is stored in `emailOutbox` and logged,
 * so verification codes can be read from the Convex dashboard/logs.
 */
export const send = internalAction({
  args: { to: v.string(), subject: v.string(), text: v.string(), html: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      console.log(`[email:dev] to=${args.to} subject="${args.subject}"\n${args.text}`);
      await ctx.runMutation(internal.email.record, { ...args, status: "logged" });
      return;
    }
    const from = process.env.EMAIL_FROM ?? "EscrowShield <notifications@escrowshield.example>";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [args.to], subject: args.subject, text: args.text, html: args.html }),
      });
      if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
      await ctx.runMutation(internal.email.record, { ...args, html: undefined, text: "[sent]", status: "sent" });
    } catch (e) {
      await ctx.runMutation(internal.email.record, {
        ...args,
        html: undefined,
        text: "[failed]",
        status: "failed",
        error: String(e),
      });
      throw e;
    }
  },
});

export const record = internalMutation({
  args: {
    to: v.string(),
    subject: v.string(),
    text: v.string(),
    html: v.optional(v.string()),
    status: v.union(v.literal("logged"), v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("emailOutbox", { ...args, at: Date.now() });
  },
});
