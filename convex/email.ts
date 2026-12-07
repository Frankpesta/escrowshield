import { v } from "convex/values";
import { internalAction } from "./_generated/server";

/**
 * Sends a transactional email through Resend. RESEND_API_KEY and EMAIL_FROM
 * must be set on the Convex deployment. Email content is never stored or
 * logged; a failed send throws, so it shows in the Convex logs with the
 * recipient and Resend's error only.
 */
export const send = internalAction({
  args: { to: v.string(), subject: v.string(), text: v.string(), html: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!apiKey || !from) throw new Error("Email is not configured: set RESEND_API_KEY and EMAIL_FROM on the Convex deployment");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [args.to], subject: args.subject, text: args.text, html: args.html }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status} sending to ${args.to}: ${await res.text()}`);
  },
});
