/**
 * Dev-only maintenance. Internal: callable only from the CLI/dashboard, e.g.
 *   npx convex run devTools:removeTestAccounts
 * Refuses to run when APP_URL is not localhost.
 */
import { internalMutation } from "./_generated/server";

export const removeTestAccounts = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!(process.env.APP_URL ?? "").startsWith("http://localhost")) throw new Error("Dev deployments only.");
    const users = (await ctx.db.query("users").collect()).filter((u) => u.email.endsWith("@example.com"));
    for (const u of users) {
      for (const s of await ctx.db.query("authSessions").withIndex("by_user_state", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(s._id);
      for (const c of await ctx.db.query("credentials").withIndex("by_user", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(c._id);
      for (const a of await ctx.db.query("admins").withIndex("by_userId", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(a._id);
      for (const l of await ctx.db.query("sessionsLog").withIndex("by_user_at", (q) => q.eq("userId", u._id)).collect()) await ctx.db.delete(l._id);
      await ctx.db.delete(u._id);
    }
    for (const t of await ctx.db.query("authTokens").collect()) if (t.email.endsWith("@example.com")) await ctx.db.delete(t._id);
    for (const e of await ctx.db.query("emailOutbox").collect()) if (e.to.endsWith("@example.com")) await ctx.db.delete(e._id);
    for (const th of await ctx.db.query("authThrottle").collect()) await ctx.db.delete(th._id);
    return { removedUsers: users.length };
  },
});
