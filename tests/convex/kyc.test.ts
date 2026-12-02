/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { requireKyc } from "../../convex/lib/auth";
import { expectCode, makeUser, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  delete process.env.RESEND_API_KEY;
});
afterEach(() => vi.useRealTimers());

async function storeFile(t: T, type = "image/jpeg", bytes = 2048) {
  return await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
}

async function validSubmission(t: T, overrides: Record<string, unknown> = {}) {
  return {
    legalName: "Ada Lovelace",
    dateOfBirth: "1990-05-17",
    country: "GB",
    addressLine: "12 St James's Square",
    city: "London",
    postalCode: "SW1Y 4JH",
    idType: "national_id" as const,
    idFrontId: await storeFile(t),
    idBackId: await storeFile(t, "image/png"),
    proofOfAddressId: await storeFile(t, "application/pdf"),
    ...overrides,
  };
}

const getUser = (t: T, id: Id<"users">) => t.run((ctx) => ctx.db.get(id));

describe("KYC gate (requireKyc)", () => {
  /** Runs the guard against a real DB row with the given identity. */
  async function guard(t: T, userId: Id<"users">, sessionId: Id<"authSessions">) {
    return await t.run(async (ctx) => {
      const fake = { ...ctx, auth: { getUserIdentity: async () => ({ subject: userId, sid: sessionId }) } };
      try {
        await requireKyc(fake as never);
        return "ok";
      } catch (e) {
        return (e as { data?: { code?: string } }).data?.code ?? String(e);
      }
    });
  }

  it.each([
    ["none", "KYC_REQUIRED"],
    ["pending", "KYC_REQUIRED"],
    ["rejected", "KYC_REQUIRED"],
    ["approved", "ok"],
  ] as const)("kycStatus=%s → %s", async (kycStatus, expected) => {
    const t = setup();
    const u = await makeUser(t, { username: `u_${kycStatus}`, kycStatus });
    expect(await guard(t, u.userId, u.sessionId)).toBe(expected);
  });

  it("blocks unverified email and suspended accounts even when approved", async () => {
    const t = setup();
    const a = await makeUser(t, { username: "noemail", kycStatus: "approved", emailVerified: false });
    expect(await guard(t, a.userId, a.sessionId)).toBe("EMAIL_UNVERIFIED");
    const b = await makeUser(t, { username: "susp", kycStatus: "approved", status: "suspended" });
    expect(await guard(t, b.userId, b.sessionId)).toBe("SUSPENDED");
  });

});

describe("KYC submission", () => {
  it("submits, marks the user pending and emails a receipt", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "ada" });
    await u.client.mutation(api.kyc.submit, await validSubmission(t));
    expect((await getUser(t, u.userId))!.kycStatus).toBe("pending");
    const mine = await u.client.query(api.kyc.mine, {});
    expect(mine.latest?.status).toBe("pending");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const mail = await t.run((ctx) => ctx.db.query("emailOutbox").collect());
    expect(mail.some((m) => m.to === "ada@example.com" && /received/.test(m.subject))).toBe(true);
  });

  it("refuses a second submission while one is pending", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "twice" });
    await u.client.mutation(api.kyc.submit, await validSubmission(t));
    await expectCode(u.client.mutation(api.kyc.submit, await validSubmission(t)), "KYC_PENDING");
    await expectCode(u.client.mutation(api.kyc.generateUploadUrl, {}), "KYC_PENDING");
  });

  it("requires a verified email", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "unv", emailVerified: false });
    await expectCode(u.client.mutation(api.kyc.submit, await validSubmission(t)), "EMAIL_UNVERIFIED");
  });

  it("validates details: age, country, name", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "kid" });
    await expectCode(u.client.mutation(api.kyc.submit, await validSubmission(t, { dateOfBirth: "2010-01-01" })), "INVALID");
    await expectCode(u.client.mutation(api.kyc.submit, await validSubmission(t, { country: "ZZ" })), "INVALID");
    await expectCode(u.client.mutation(api.kyc.submit, await validSubmission(t, { legalName: "<script>" })), "INVALID");
  });

  it("needs the ID back except for passports", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "back" });
    await expectCode(u.client.mutation(api.kyc.submit, await validSubmission(t, { idBackId: undefined })), "INVALID");
    await u.client.mutation(api.kyc.submit, await validSubmission(t, { idType: "passport", idBackId: undefined }));
    expect((await getUser(t, u.userId))!.kycStatus).toBe("pending");
  });

  it("rejects bad file types, oversize files and reused files", async () => {
    const t = setup();
    const u = await makeUser(t, { username: "files" });
    const exe = await storeFile(t, "application/x-msdownload");
    await expectCode(u.client.mutation(api.kyc.submit, await validSubmission(t, { idFrontId: exe })), "INVALID_FILE");
    const huge = await storeFile(t, "image/jpeg", 10 * 1024 * 1024 + 1);
    await expectCode(u.client.mutation(api.kyc.submit, await validSubmission(t, { idFrontId: huge })), "INVALID_FILE");
    const same = await storeFile(t);
    await expectCode(
      u.client.mutation(api.kyc.submit, await validSubmission(t, { idFrontId: same, idBackId: same })),
      "INVALID",
    );
  });
});

describe("admin review", () => {
  async function pendingCase(t: T) {
    const u = await makeUser(t, { username: "trader" });
    const { submissionId } = await u.client.mutation(api.kyc.submit, await validSubmission(t));
    const admin = await makeUser(t, { username: "boss", admin: true });
    return { u, admin, submissionId };
  }

  it("approve unlocks the account, grants tier 1 and audits", async () => {
    const t = setup();
    const { u, admin, submissionId } = await pendingCase(t);
    expect((await admin.client.query(api.kyc.adminList, { status: "pending" })).map((r) => r.id)).toEqual([submissionId]);
    await admin.client.mutation(api.kyc.approve, { id: submissionId });
    const user = (await getUser(t, u.userId))!;
    expect(user.kycStatus).toBe("approved");
    expect(user.tier).toBe(1);
    const audit = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(audit.some((a) => a.action === "kyc.approve" && a.actorId === admin.userId)).toBe(true);
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.some((n) => n.userId === u.userId && n.type === "kyc_approved")).toBe(true);
    // Reviewing twice is impossible.
    await expectCode(admin.client.mutation(api.kyc.approve, { id: submissionId }), "ALREADY_REVIEWED");
  });

  it("reject needs a reason; the user can then resubmit and be approved", async () => {
    const t = setup();
    const { u, admin, submissionId } = await pendingCase(t);
    await expectCode(admin.client.mutation(api.kyc.reject, { id: submissionId, reason: "blurry" }), "INVALID");
    await admin.client.mutation(api.kyc.reject, { id: submissionId, reason: "The ID photo is too blurry to read." });
    expect((await getUser(t, u.userId))!.kycStatus).toBe("rejected");
    const mine = await u.client.query(api.kyc.mine, {});
    expect(mine.latest?.rejectionReason).toBe("The ID photo is too blurry to read.");

    const { submissionId: second } = await u.client.mutation(api.kyc.submit, await validSubmission(t));
    expect((await getUser(t, u.userId))!.kycStatus).toBe("pending");
    const detail = await admin.client.query(api.kyc.adminGet, { id: second });
    expect(detail?.history.map((h) => h.status)).toEqual(["rejected"]);
    await admin.client.mutation(api.kyc.approve, { id: second });
    expect((await getUser(t, u.userId))!.kycStatus).toBe("approved");
  });

  it("only admins can list, view or decide", async () => {
    const t = setup();
    const { u, submissionId } = await pendingCase(t);
    await expectCode(u.client.query(api.kyc.adminList, { status: "pending" }), "UNAUTHENTICATED");
    await expectCode(u.client.query(api.kyc.adminGet, { id: submissionId }), "UNAUTHENTICATED");
    await expectCode(u.client.mutation(api.kyc.approve, { id: submissionId }), "UNAUTHENTICATED");
    await expectCode(t.mutation(api.kyc.reject, { id: submissionId, reason: "Anonymous attempt here" }), "UNAUTHENTICATED");
  });

  it("an admin can't review a personal account linked to them", async () => {
    const t = setup();
    const { u, admin, submissionId } = await pendingCase(t);
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("admins").collect())[0]!;
      await ctx.db.patch(row._id, { linkedUserIds: [u.userId] });
    });
    await expectCode(admin.client.mutation(api.kyc.approve, { id: submissionId }), "CONFLICT_OF_INTEREST");
  });
});
