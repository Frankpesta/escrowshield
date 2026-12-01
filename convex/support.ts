import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { getAuth } from "./lib/auth";
import * as throttle from "./lib/throttle";
import { EMAIL_RE, TIME } from "./lib/constants";

export const TOPICS = [
  "A transaction",
  "Paying",
  "Payouts and refunds",
  "Identity verification",
  "My account",
  "Report a scam or fake site",
  "Business enquiry",
  "Something else",
] as const;

/** Contact form / in-app support. Saved to supportTickets and emailed to support. */
export const createTicket = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    topic: v.string(),
    txRef: v.optional(v.string()),
    message: v.string(),
    website: v.optional(v.string()), // honeypot: real users leave it empty
  },
  handler: async (ctx, args) => {
    if (args.website) return { ok: true as const }; // silently drop bots
    const email = args.email.trim().toLowerCase();
    const name = args.name.trim().slice(0, 100);
    const message = args.message.trim();
    if (!EMAIL_RE.test(email)) return { ok: false as const, error: "Enter a valid email address." };
    if (!(TOPICS as readonly string[]).includes(args.topic)) return { ok: false as const, error: "Choose a topic." };
    if (message.length < 10) return { ok: false as const, error: "Please tell us a little more (at least 10 characters)." };
    if (message.length > 5000) return { ok: false as const, error: "Please keep your message under 5,000 characters." };
    const txRef = args.txRef?.trim().toUpperCase() || undefined;
    if (txRef && !/^ES-[A-Z0-9]{5,8}$/.test(txRef)) return { ok: false as const, error: "Transaction IDs look like ES-AB12C." };
    if (!(await throttle.consume(ctx, `support:email:${email}`, 5, TIME.HOUR))) {
      return { ok: false as const, error: "You've sent several messages recently. Please wait a little before sending another." };
    }
    const auth = await getAuth(ctx);
    const now = Date.now();
    const id = await ctx.db.insert("supportTickets", {
      userId: auth?.user._id,
      name,
      email,
      topic: args.topic,
      txRef,
      message,
      status: "open",
      replies: [],
      createdAt: now,
    });
    const to = process.env.SUPPORT_EMAIL;
    if (to) {
      await ctx.scheduler.runAfter(0, internal.email.send, {
        to,
        subject: `[Support] ${args.topic}${txRef ? ` · ${txRef}` : ""} — ${name || email}`,
        text: `From: ${name} <${email}>\nTopic: ${args.topic}\nTransaction: ${txRef ?? "—"}\nTicket: ${id}\n\n${message}`,
      });
    }
    return { ok: true as const };
  },
});
