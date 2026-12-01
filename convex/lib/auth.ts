import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export type AuthedUser = {
  user: Doc<"users">;
  session: Doc<"authSessions">;
};

/**
 * Resolve the caller from the Convex JWT, then re-check the session behind `sid`
 * so a revoked session stops working immediately (not only at JWT expiry).
 */
export async function getAuth(ctx: QueryCtx): Promise<AuthedUser | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const sid = identity.sid as string | undefined;
  if (!sid) return null;
  const sessionId = ctx.db.normalizeId("authSessions", sid);
  if (!sessionId) return null;
  const session = await ctx.db.get(sessionId);
  const now = Date.now();
  if (
    !session ||
    session.state !== "active" ||
    session.idleExpiresAt < now ||
    session.absoluteExpiresAt < now ||
    session.userId !== (identity.subject as Id<"users">)
  ) {
    return null;
  }
  const user = await ctx.db.get(session.userId);
  if (!user || user.deletedAt) return null;
  return { user, session };
}

export function fail(code: string, message: string): never {
  throw new ConvexError({ code, message });
}

/** Any signed-in, non-banned user session (kind "user"). */
export async function requireUser(ctx: QueryCtx): Promise<AuthedUser> {
  const auth = await getAuth(ctx);
  if (!auth || auth.session.kind !== "user") fail("UNAUTHENTICATED", "Please sign in.");
  if (auth.user.status === "banned") fail("BANNED", "This account has been closed.");
  return auth;
}

/** Signed in with a verified email. */
export async function requireVerifiedEmail(ctx: QueryCtx): Promise<AuthedUser> {
  const auth = await requireUser(ctx);
  if (!auth.user.emailVerifiedAt) fail("EMAIL_UNVERIFIED", "Verify your email first.");
  return auth;
}

/** Verified email + approved KYC + active account: required for every deal/wallet action. */
export async function requireKyc(ctx: QueryCtx): Promise<AuthedUser> {
  const auth = await requireVerifiedEmail(ctx);
  if (auth.user.kycStatus !== "approved") {
    fail("KYC_REQUIRED", "Complete identity verification to use this feature.");
  }
  if (auth.user.status !== "active") fail("SUSPENDED", "This account is suspended.");
  return auth;
}

export type AuthedAdmin = AuthedUser & { admin: Doc<"admins"> };

/** Active admin with an admin-kind session. */
export async function requireAdmin(ctx: QueryCtx): Promise<AuthedAdmin> {
  const auth = await getAuth(ctx);
  if (!auth || auth.session.kind !== "admin") fail("UNAUTHENTICATED", "Admin sign-in required.");
  const admin = await ctx.db
    .query("admins")
    .withIndex("by_userId", (q) => q.eq("userId", auth.user._id))
    .unique();
  if (!admin || !admin.active || !auth.user.isAdminAccount) fail("FORBIDDEN", "Not an admin.");
  return { ...auth, admin };
}
