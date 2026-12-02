import { v } from "convex/values";
import { query } from "./_generated/server";
import { normalizeUsername } from "./lib/validation";

/** Public profile (/u/[username]): no private data, no email, no country of residence. */
export const get = query({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    const u = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", normalizeUsername(username)))
      .unique();
    if (!u || u.deletedAt || u.isAdminAccount || u.status === "banned") return null;
    const ratings = await ctx.db
      .query("ratings")
      .withIndex("by_toUser", (q) => q.eq("toUserId", u._id))
      .order("desc")
      .take(10);
    const reviews = [];
    for (const r of ratings) {
      const from = await ctx.db.get(r.fromUserId);
      reviews.push({ stars: r.stars, comment: r.comment ?? null, from: from?.username ?? "user", at: r.at });
    }
    return {
      username: u.username,
      displayName: u.displayName ?? null,
      bio: u.bio ?? null,
      memberSince: u._creationTime,
      verified: u.kycStatus === "approved",
      completedCount: u.completedCount,
      ratingAvg: u.ratingAvg,
      ratingCount: u.ratingCount,
      reviews,
    };
  },
});
