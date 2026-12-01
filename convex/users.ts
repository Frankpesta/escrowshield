import { query } from "./_generated/server";
import { getAuth } from "./lib/auth";

/** The signed-in user's own profile (null when signed out). */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getAuth(ctx);
    if (!auth) return null;
    const { user, session } = auth;
    return {
      id: user._id,
      email: user.email,
      emailVerified: !!user.emailVerifiedAt,
      username: user.username,
      displayName: user.displayName ?? null,
      country: user.country ?? null,
      status: user.status,
      tier: user.tier,
      kycStatus: user.kycStatus,
      completedCount: user.completedCount,
      ratingAvg: user.ratingAvg,
      ratingCount: user.ratingCount,
      antiPhishingCode: user.antiPhishingCode ?? null,
      memberSince: user._creationTime,
      sessionKind: session.kind,
    };
  },
});
