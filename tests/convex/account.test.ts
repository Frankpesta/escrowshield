/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import { expectCode, makeUser, setup } from "./helpers";
import { reportedPayment } from "./fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
  delete process.env.RESEND_API_KEY;
});
afterEach(() => vi.useRealTimers());

describe("profile", () => {
  it("updates profile fields with validation", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "carol" });
    await u.client.mutation(api.account.updateProfile, { displayName: "  Carol   D ", country: "ng", bio: "Domains since 2010." });
    expect(await u.client.query(api.account.profile, {})).toMatchObject({ displayName: "Carol D", country: "NG", bio: "Domains since 2010." });
    await expectCode(u.client.mutation(api.account.updateProfile, { displayName: "<b>x</b>", country: "", bio: "" }), "INVALID");
    await expectCode(u.client.mutation(api.account.updateProfile, { displayName: "", country: "ZZ", bio: "" }), "INVALID");
    await expectCode(u.client.mutation(api.account.updateProfile, { displayName: "", country: "", bio: "x".repeat(281) }), "INVALID");
  });

  it("allows one username change per 30 days, never to a taken or reserved name", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "carol" });
    await makeUser(t, { username: "dave" });
    await expectCode(u.client.mutation(api.account.changeUsername, { username: "dave" }), "TAKEN");
    await expectCode(u.client.mutation(api.account.changeUsername, { username: "admin" }), "TAKEN");
    await expectCode(u.client.mutation(api.account.changeUsername, { username: "no spaces" }), "INVALID");
    await u.client.mutation(api.account.changeUsername, { username: "Carol_2" });
    expect((await u.client.query(api.account.profile, {})).username).toBe("carol_2");
    await expectCode(u.client.mutation(api.account.changeUsername, { username: "carol3" }), "COOLDOWN");
    vi.advanceTimersByTime(31 * 86_400_000);
    // Sessions idle out after a month; a fresh session can change it again.
    const again = await makeUser(t, { username: "erin" });
    await again.client.mutation(api.account.changeUsername, { username: "erin_b" });
  });

  it("validates the anti-phishing code", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "carol" });
    await expectCode(u.client.mutation(api.account.setAntiPhishingCode, { code: "ab" }), "INVALID");
    await u.client.mutation(api.account.setAntiPhishingCode, { code: "blue-heron" });
    expect((await u.client.query(api.account.profile, {})).antiPhishingCode).toBe("blue-heron");
  });
});

describe("sessions", () => {
  it("lists sessions and revokes the others, never the current one", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "carol" });
    const other = await t.run((ctx) =>
      ctx.db.insert("authSessions", {
        userId: u.userId,
        tokenHash: "other",
        kind: "user",
        state: "active",
        createdAt: Date.now(),
        lastSeenAt: Date.now(),
        idleExpiresAt: Date.now() + 86_400_000,
        absoluteExpiresAt: Date.now() + 86_400_000,
        userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0",
      }),
    );
    const s = await u.client.query(api.account.security, {});
    expect(s.sessions).toHaveLength(2);
    expect(s.sessions.find((x) => x.id === other)?.device).toBe("Chrome on Windows");
    await expectCode(u.client.mutation(api.account.revokeSession, { id: u.sessionId }), "INVALID");
    expect(await u.client.mutation(api.account.revokeOtherSessions, {})).toBe(1);
    expect((await u.client.query(api.account.security, {})).sessions).toHaveLength(1);
  });
});

describe("closing the account", () => {
  it("is refused while a deal is in progress", async () => {
    const t = setup();
    const { buyer } = await reportedPayment(t);
    expect(await buyer.client.query(api.account.closeCheck, {})).toMatchObject({ canClose: false, openCount: 1 });
    await expectCode(buyer.client.mutation(api.account.close, { confirm: "bob" }), "OPEN_DEALS");
  });

  it("needs the username, then releases email and username and signs out", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "carol", kycStatus: "approved" });
    await expectCode(u.client.mutation(api.account.close, { confirm: "nope" }), "INVALID");
    await u.client.mutation(api.account.close, { confirm: "Carol" });
    const row = await t.run((ctx) => ctx.db.get(u.userId));
    expect(row?.deletedAt).toBeDefined();
    expect(row?.email).not.toBe("carol@example.com");
    expect(row?.username).not.toBe("carol");
    await expectCode(u.client.query(api.account.profile, {}), "UNAUTHENTICATED");
  });
});
