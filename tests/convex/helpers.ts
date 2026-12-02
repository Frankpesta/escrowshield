/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect } from "vitest";
import schema from "../../convex/schema";
import type { Id } from "../../convex/_generated/dataModel";
import { SESSION } from "../../convex/lib/constants";

const modules = import.meta.glob("../../convex/**/*.ts");
export const setup = () => convexTest(schema, modules);
export type T = ReturnType<typeof setup>;

type KycStatus = "none" | "pending" | "approved" | "rejected";

/** Insert a user with an active session; returns a client acting as them. */
export async function makeUser(
  t: T,
  opts: { username: string; kycStatus?: KycStatus; emailVerified?: boolean; admin?: boolean; status?: "active" | "suspended"; tier?: number },
) {
  const now = Date.now();
  const { userId, sessionId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      email: `${opts.username}@example.com`,
      emailVerifiedAt: opts.emailVerified === false ? undefined : now,
      username: opts.username,
      status: opts.status ?? "active",
      // KYC approval grants tier 1; tests default approved users to tier 2 so typical deal sizes fit.
      tier: opts.tier ?? (opts.kycStatus === "approved" ? 2 : 0),
      riskScore: 0,
      completedCount: 0,
      ratingAvg: 0,
      ratingCount: 0,
      kycStatus: opts.kycStatus ?? "none",
      isAdminAccount: !!opts.admin,
      updatedAt: now,
    });
    if (opts.admin) {
      await ctx.db.insert("admins", { userId, active: true, ipAllowlist: [], linkedUserIds: [], createdAt: now });
    }
    const kind = opts.admin ? "admin" : "user";
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      tokenHash: `hash-${opts.username}`,
      kind,
      state: "active",
      createdAt: now,
      lastSeenAt: now,
      idleExpiresAt: now + SESSION[kind].idle,
      absoluteExpiresAt: now + SESSION[kind].absolute,
    });
    return { userId, sessionId };
  });
  const client = t.withIdentity({ subject: userId, sid: sessionId } as never);
  return { userId, sessionId, client, email: `${opts.username}@example.com` };
}

export async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    const got = (e as { data?: { code?: string } }).data?.code;
    if (got !== code) throw new Error(`expected ${code}, got ${got ?? String(e)}`);
    return true;
  });
}

export const getTx = (t: T, id: Id<"transactions">) => t.run((ctx) => ctx.db.get(id));
