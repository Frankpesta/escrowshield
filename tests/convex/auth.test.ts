/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../../convex/schema";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { SESSION, TIME } from "../../convex/lib/constants";

const modules = import.meta.glob("../../convex/**/*.ts");
const FAKE_HASH = "$argon2id$v=19$m=19456,t=2,p=1$fake$fake";

function setup() {
  return convexTest(schema, modules);
}

beforeEach(() => {
  vi.useFakeTimers();
  delete process.env.RESEND_API_KEY;
  process.env.AUTH_INTERNAL_SECRET = "test-secret";
});
afterEach(() => vi.useRealTimers());

type T = ReturnType<typeof setup>;

async function latestCode(t: T, email: string) {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const rows = await t.run((ctx) => ctx.db.query("emailOutbox").collect());
  const mine = rows.filter((r) => r.to === email && /is your EscrowShield code/.test(r.subject));
  return mine.at(-1)?.subject.slice(0, 6);
}

async function signupVerified(t: T, email = "alice@example.com", username = "alice") {
  await t.mutation(internal.authCore.createAccount, { email, username, passwordHash: FAKE_HASH });
  const code = (await latestCode(t, email))!;
  const r = await t.mutation(internal.authCore.verifyEmail, { email, code });
  if (!r.ok) throw new Error("verify failed");
  const user = await t.run((ctx) =>
    ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique(),
  );
  return { token: r.token, userId: user!._id };
}

async function sessionFor(t: T, userId: Id<"users">) {
  return await t.run(async (ctx) =>
    (await ctx.db.query("authSessions").collect()).filter((s) => s.userId === userId && s.state === "active"),
  );
}

describe("sign up and email verification", () => {
  it("creates an unverified account and verifies with the emailed code", async () => {
    const t = setup();
    await t.mutation(internal.authCore.createAccount, { email: "a@x.com", username: "aaa", passwordHash: FAKE_HASH });
    const code = await latestCode(t, "a@x.com");
    expect(code).toMatch(/^\d{6}$/);
    expect(await t.mutation(internal.authCore.verifyEmail, { email: "a@x.com", code: "000000" === code ? "111111" : "000000" })).toEqual({ ok: false });
    const ok = await t.mutation(internal.authCore.verifyEmail, { email: "a@x.com", code: code! });
    expect(ok.ok).toBe(true);
    // Single use.
    expect((await t.mutation(internal.authCore.verifyEmail, { email: "a@x.com", code: code! })).ok).toBe(false);
  });

  it("locks a code after 5 wrong attempts", async () => {
    const t = setup();
    await t.mutation(internal.authCore.createAccount, { email: "b@x.com", username: "bbb", passwordHash: FAKE_HASH });
    const code = (await latestCode(t, "b@x.com"))!;
    const wrong = code === "123456" ? "654321" : "123456";
    for (let i = 0; i < 5; i++) await t.mutation(internal.authCore.verifyEmail, { email: "b@x.com", code: wrong });
    expect((await t.mutation(internal.authCore.verifyEmail, { email: "b@x.com", code })).ok).toBe(false);
  });

  it("does not reveal whether an email is registered", async () => {
    const t = setup();
    const first = await t.mutation(internal.authCore.createAccount, { email: "c@x.com", username: "ccc", passwordHash: FAKE_HASH });
    const again = await t.mutation(internal.authCore.createAccount, { email: "c@x.com", username: "ccc2", passwordHash: FAKE_HASH });
    expect(again).toEqual(first);
    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(users).toHaveLength(1);
  });
});

describe("session lifecycle", () => {
  it("mints a JWT for an active session and rejects the wrong kind", async () => {
    const t = setup();
    const { token } = await signupVerified(t);
    const minted = await t.mutation(internal.authCore.mintToken, { token, kind: "user" });
    expect(minted?.jwt).toBeTruthy();
    expect(await t.mutation(internal.authCore.mintToken, { token, kind: "admin" })).toBeNull();
  });

  it("expires after the idle timeout", async () => {
    const t = setup();
    const { token } = await signupVerified(t);
    vi.advanceTimersByTime(SESSION.user.idle + TIME.MINUTE);
    expect(await t.mutation(internal.authCore.mintToken, { token, kind: "user" })).toBeNull();
  });

  it("slides the idle timeout but never past the absolute lifetime", async () => {
    const t = setup();
    const { token } = await signupVerified(t);
    // Touch every 6.5 days: alive through day 26, dead at day 32.5 (> 30-day absolute lifetime).
    for (let d = 0; d < 5; d++) {
      vi.advanceTimersByTime(6.5 * TIME.DAY);
      const r = await t.mutation(internal.authCore.mintToken, { token, kind: "user" });
      if (d < 4) expect(r).not.toBeNull();
      else expect(r).toBeNull();
    }
  });

  it("revocation stops a still-valid JWT on the next call", async () => {
    const t = setup();
    const { token, userId } = await signupVerified(t);
    const [session] = await sessionFor(t, userId);
    const asUser = t.withIdentity({ subject: userId, sid: session!._id } as never);
    expect((await asUser.query(api.users.me, {}))?.id).toBe(userId);
    await t.mutation(internal.authCore.logout, { token });
    expect(await asUser.query(api.users.me, {})).toBeNull();
  });

  it("rejects an identity whose sid belongs to another user", async () => {
    const t = setup();
    const a = await signupVerified(t, "a@x.com", "user_a");
    const b = await signupVerified(t, "b@x.com", "user_b");
    const [sessionB] = await sessionFor(t, b.userId);
    const forged = t.withIdentity({ subject: a.userId, sid: sessionB!._id } as never);
    expect(await forged.query(api.users.me, {})).toBeNull();
  });

  it("password change revokes other sessions and rotates the current one", async () => {
    const t = setup();
    const { userId } = await signupVerified(t);
    await t.mutation(internal.authCore.completeLogin, { userId, email: "alice@example.com", kind: "user" });
    const before = await sessionFor(t, userId);
    expect(before.length).toBe(2);
    const r = await t.mutation(internal.authCore.setPassword, {
      userId,
      passwordHash: FAKE_HASH,
      keepSessionId: before[0]!._id,
      event: "password_change",
    });
    const after = await sessionFor(t, userId);
    expect(after).toHaveLength(1);
    expect(before.map((s) => s._id)).not.toContain(after[0]!._id);
    expect(r.token).toBeTruthy();
  });

  it("password reset revokes every session", async () => {
    const t = setup();
    const { userId } = await signupVerified(t);
    await t.mutation(internal.authCore.setPassword, { userId, passwordHash: FAKE_HASH, event: "password_reset" });
    expect(await sessionFor(t, userId)).toHaveLength(0);
  });
});

describe("brute-force protection", () => {
  it("requires captcha after 2 failures and locks after 5, doubling each time", async () => {
    const t = setup();
    const { userId } = await signupVerified(t);
    const email = "alice@example.com";
    let r = { locked: false, captchaRequired: false };
    for (let i = 1; i <= 2; i++) r = await t.mutation(internal.authCore.recordLoginFailure, { email, userId, ip: "1.1.1.1" });
    expect(r.captchaRequired).toBe(true);
    for (let i = 3; i <= 5; i++) r = await t.mutation(internal.authCore.recordLoginFailure, { email, userId, ip: "1.1.1.1" });
    expect(r.locked).toBe(true);
    const ctx1 = await t.query(internal.authCore.loginContext, { email, ip: "1.1.1.1", kind: "user" });
    expect(Math.abs(ctx1.blockedUntil! - Date.now() - 15 * TIME.MINUTE)).toBeLessThan(1000);

    vi.advanceTimersByTime(16 * TIME.MINUTE);
    for (let i = 0; i < 5; i++) await t.mutation(internal.authCore.recordLoginFailure, { email, userId });
    const ctx2 = await t.query(internal.authCore.loginContext, { email, kind: "user" });
    expect(Math.abs(ctx2.blockedUntil! - Date.now() - 30 * TIME.MINUTE)).toBeLessThan(1000);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const mails = await t.run((ctx) => ctx.db.query("emailOutbox").collect());
    expect(mails.some((m) => m.subject.includes("locked"))).toBe(true);
  });

  it("separates user and admin logins", async () => {
    const t = setup();
    const { userId } = await signupVerified(t);
    expect((await t.query(internal.authCore.loginContext, { email: "alice@example.com", kind: "user" })).allowed).toBe(true);
    expect((await t.query(internal.authCore.loginContext, { email: "alice@example.com", kind: "admin" })).allowed).toBe(false);

    await t.mutation(internal.authCore.activateAdmin, { email: "boss@x.com", username: "boss", passwordHash: FAKE_HASH });
    expect((await t.query(internal.authCore.loginContext, { email: "boss@x.com", kind: "admin" })).allowed).toBe(true);
    expect((await t.query(internal.authCore.loginContext, { email: "boss@x.com", kind: "user" })).allowed).toBe(false);
    void userId;
  });

  it("enforces an admin IP allowlist", async () => {
    const t = setup();
    await t.mutation(internal.authCore.activateAdmin, { email: "boss@x.com", username: "boss", passwordHash: FAKE_HASH });
    await t.run(async (ctx) => {
      const admin = (await ctx.db.query("admins").collect())[0]!;
      await ctx.db.patch(admin._id, { ipAllowlist: ["10.0.0.1"] });
    });
    expect((await t.query(internal.authCore.loginContext, { email: "boss@x.com", kind: "admin", ip: "10.0.0.1" })).allowed).toBe(true);
    expect((await t.query(internal.authCore.loginContext, { email: "boss@x.com", kind: "admin", ip: "9.9.9.9" })).allowed).toBe(false);
  });
});

describe("HTTP auth routes", () => {
  it("refuse calls without the internal secret", async () => {
    const t = setup();
    const res = await t.fetch("/auth/login", { method: "POST", body: JSON.stringify({}) });
    expect(res.status).toBe(403);
    const wrong = await t.fetch("/auth/login", {
      method: "POST",
      headers: { "X-Internal-Auth": "nope" },
      body: JSON.stringify({}),
    });
    expect(wrong.status).toBe(403);
  });

  it("issue tokens only with the secret", async () => {
    const t = setup();
    const { token } = await signupVerified(t);
    const res = await t.fetch("/auth/token", {
      method: "POST",
      headers: { "X-Internal-Auth": "test-secret", "Content-Type": "application/json" },
      body: JSON.stringify({ token, kind: "user" }),
    });
    const body = (await res.json()) as { ok: boolean; jwt?: string };
    expect(body.ok).toBe(true);
    expect(body.jwt).toBeTruthy();
  });
});
