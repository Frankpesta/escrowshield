import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { fail, getAuth, requireUser } from "./lib/auth";
import * as throttle from "./lib/throttle";
import { EMAIL_RE, TIME } from "./lib/constants";
import { alertAdmins } from "./lib/notify";

export const TOPICS = [
  "A transaction",
  "Paying",
  "Payouts and refunds",
  "Identity verification",
  "My account",
  "Report a scam or fake site",
  "Security issue",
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
    // Signed-out requests can use any email address, so they also share a global cap.
    if (!auth && !(await throttle.consume(ctx, "support:anon", 100, TIME.HOUR))) {
      return { ok: false as const, error: "We're receiving a lot of messages right now. Please try again in a little while, or sign in to contact us." };
    }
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
    await alertAdmins(ctx, {
      kind: "support_ticket",
      title: `Support request: ${args.topic}`,
      body: `${name || email}${txRef ? ` about ${txRef}` : ""}: ${message.slice(0, 160)}`,
      link: `/admin/support?id=${id}`,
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

// ───────────────────────── Signed-in users: their own tickets ─────────────────────────

/** Tickets sent while signed in, or from the account's email address. */
async function ticketsOf(ctx: QueryCtx, user: Doc<"users">) {
  const byUser = await ctx.db.query("supportTickets").withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
  const byEmail = await ctx.db.query("supportTickets").withIndex("by_email", (q) => q.eq("email", user.email)).collect();
  const seen = new Set<string>();
  return [...byUser, ...byEmail].filter((t) => (seen.has(t._id) ? false : (seen.add(t._id), true))).sort((a, b) => b.createdAt - a.createdAt);
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    return (await ticketsOf(ctx, user)).slice(0, 50).map((t) => ({
      id: t._id,
      topic: t.topic,
      txRef: t.txRef ?? null,
      status: t.status,
      message: t.message,
      replies: t.replies.map((r) => ({ by: r.by, body: r.body, at: r.at })),
      createdAt: t.createdAt,
      updatedAt: t.updatedAt ?? t.createdAt,
    }));
  },
});

export const reply = mutation({
  args: { id: v.id("supportTickets"), body: v.string() },
  handler: async (ctx, a) => {
    const { user } = await requireUser(ctx);
    const t = await ctx.db.get(a.id);
    if (!t || (t.userId !== user._id && t.email !== user.email)) fail("NOT_FOUND", "Ticket not found.");
    const body = a.body.trim();
    if (body.length < 2 || body.length > 5000) fail("INVALID", "Write a reply of up to 5,000 characters.");
    if (t.replies.length >= 100) fail("LIMIT", "This ticket is very long. Please open a new request.");
    if (!(await throttle.consume(ctx, `support:reply:${user._id}`, 20, TIME.HOUR))) fail("RATE_LIMITED", "You've sent several replies recently. Please wait a little.");
    const now = Date.now();
    await ctx.db.patch(t._id, { replies: [...t.replies, { by: "user", authorId: user._id, body, at: now }], status: "open", updatedAt: now });
    await alertAdmins(ctx, {
      kind: "support_ticket",
      title: `Reply on support request: ${t.topic}`,
      body: `@${user.username}: ${body.slice(0, 160)}`,
      link: `/admin/support?id=${t._id}`,
    });
  },
});
