import { v } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, getAuth, requireAdmin, requireUser, requireVerifiedEmail } from "./lib/auth";
import { emails } from "./lib/emailTemplates";
import { claimUpload } from "./lib/files";
import { alertAdmins } from "./lib/notify";
import { needsIdBack, REJECTION_REASON, validateKycDetails, validateKycFile } from "./lib/kycValidation";
import { rateLimit } from "./lib/rateLimit";

/**
 * Manual KYC (plan §1): the user submits personal details, ID front/back and a proof of
 * address; an admin approves or rejects with a reason. Files live in private storage and
 * are served only to admins through the authenticated /kyc/file HTTP route.
 */

const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

const idTypeV = v.union(v.literal("passport"), v.literal("national_id"), v.literal("drivers_licence"));
const docV = v.union(v.literal("idFront"), v.literal("idBack"), v.literal("proofOfAddress"));

async function sendEmail(ctx: MutationCtx, user: Doc<"users">, mail: { subject: string; text: string; html: string }) {
  await ctx.scheduler.runAfter(0, internal.email.send, { to: user.email, ...mail });
}

async function notify(ctx: MutationCtx, userId: Id<"users">, type: string, title: string, body: string) {
  await ctx.db.insert("notifications", { userId, type, title, body, link: "/app/verification", at: Date.now() });
}

function assertCanSubmit(user: Doc<"users">) {
  if (user.kycStatus === "pending") fail("KYC_PENDING", "Your documents are already being reviewed.");
  if (user.kycStatus === "approved") fail("KYC_APPROVED", "Your identity is already verified.");
}

// ───────────────────────── User ─────────────────────────

/** Short-lived upload URL for one KYC document. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireVerifiedEmail(ctx);
    assertCanSubmit(user);
    await rateLimit(ctx, "kycUpload", user._id);
    return await ctx.storage.generateUploadUrl();
  },
});

export const submit = mutation({
  args: {
    legalName: v.string(),
    dateOfBirth: v.string(),
    country: v.string(),
    addressLine: v.string(),
    city: v.string(),
    postalCode: v.optional(v.string()),
    idType: idTypeV,
    idFrontId: v.id("_storage"),
    idBackId: v.optional(v.id("_storage")),
    proofOfAddressId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireVerifiedEmail(ctx);
    assertCanSubmit(user);
    if (user.status !== "active") fail("SUSPENDED", "This account is suspended.");

    const errors = validateKycDetails(args, new Date());
    const firstError = Object.values(errors)[0];
    if (firstError) fail("INVALID", firstError);

    if (needsIdBack(args.idType) && !args.idBackId) fail("INVALID", "Upload the back of your ID.");
    const idBackId = needsIdBack(args.idType) ? args.idBackId : undefined;
    const files = [args.idFrontId, idBackId, args.proofOfAddressId].filter((x): x is Id<"_storage"> => !!x);
    if (new Set(files).size !== files.length) fail("INVALID", "Each document must be a different file.");
    for (const id of files) {
      const meta = await claimUpload(ctx, user, id);
      const err = validateKycFile({ contentType: meta.contentType, size: meta.size });
      if (err) fail("INVALID_FILE", err);
    }
    // A passport-only resubmission may have uploaded a back image anyway; don't keep it.
    if (args.idBackId && !idBackId) await ctx.storage.delete(args.idBackId);

    const now = Date.now();
    const submissionId = await ctx.db.insert("kycSubmissions", {
      userId: user._id,
      legalName: args.legalName.trim().replace(/\s+/g, " "),
      dateOfBirth: args.dateOfBirth,
      country: args.country,
      addressLine: args.addressLine.trim(),
      city: args.city.trim(),
      postalCode: args.postalCode?.trim() || undefined,
      idType: args.idType,
      idFrontId: args.idFrontId,
      idBackId,
      proofOfAddressId: args.proofOfAddressId,
      status: "pending",
      submittedAt: now,
    });
    await ctx.db.patch(user._id, { kycStatus: "pending", country: user.country ?? args.country, updatedAt: now });
    await ctx.db.insert("auditLog", {
      actorType: "user",
      actorId: user._id,
      action: "kyc.submit",
      entityType: "kycSubmission",
      entityId: submissionId,
      before: { kycStatus: user.kycStatus },
      after: { kycStatus: "pending" },
      at: now,
    });
    await sendEmail(ctx, user, emails.kycReceived(user.antiPhishingCode));
    await alertAdmins(ctx, {
      kind: "kyc_submitted",
      title: "New KYC submission",
      body: `@${user.username} submitted identity documents for review.`,
      link: `/admin/kyc/review?id=${submissionId}`,
    });
    return { submissionId };
  },
});

/** The caller's verification state, the latest submission and details to prefill a resubmission. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireUser(ctx);
    const latest = await ctx.db
      .query("kycSubmissions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .first();
    return {
      kycStatus: user.kycStatus,
      emailVerified: !!user.emailVerifiedAt,
      latest: latest && {
        status: latest.status,
        submittedAt: latest.submittedAt,
        reviewedAt: latest.reviewedAt ?? null,
        rejectionReason: latest.rejectionReason ?? null,
        idType: latest.idType,
        details: {
          legalName: latest.legalName,
          dateOfBirth: latest.dateOfBirth,
          country: latest.country,
          addressLine: latest.addressLine,
          city: latest.city,
          postalCode: latest.postalCode ?? "",
          idType: latest.idType,
        },
      },
    };
  },
});

// ───────────────────────── Admin ─────────────────────────

const statusV = v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"));

export const adminCounts = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const pending = await ctx.db
      .query("kycSubmissions")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .take(500);
    return { pending: pending.length };
  },
});

/** Review queue. Pending: oldest first (first in, first reviewed). Others: newest first. */
export const adminList = query({
  args: { status: statusV },
  handler: async (ctx, { status }) => {
    await requireAdmin(ctx);
    const rows = await ctx.db
      .query("kycSubmissions")
      .withIndex("by_status", (q) => q.eq("status", status))
      .order(status === "pending" ? "asc" : "desc")
      .take(200);
    return await Promise.all(
      rows.map(async (s) => {
        const u = await ctx.db.get(s.userId);
        return {
          id: s._id,
          legalName: s.legalName,
          country: s.country,
          idType: s.idType,
          status: s.status,
          submittedAt: s.submittedAt,
          reviewedAt: s.reviewedAt ?? null,
          rejectionReason: s.rejectionReason ?? null,
          user: u && { id: u._id, username: u.username, email: u.email },
        };
      }),
    );
  },
});

export const adminGet = query({
  args: { id: v.id("kycSubmissions") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const s = await ctx.db.get(id);
    if (!s) return null;
    const user = await ctx.db.get(s.userId);
    const reviewer = s.reviewedBy ? await ctx.db.get(s.reviewedBy) : null;
    const history = await ctx.db
      .query("kycSubmissions")
      .withIndex("by_user", (q) => q.eq("userId", s.userId))
      .order("desc")
      .take(20);
    const fileMeta = async (sid: Id<"_storage"> | undefined) => {
      if (!sid) return null;
      const m = await ctx.db.system.get(sid);
      return m ? { contentType: m.contentType ?? "application/octet-stream", size: m.size } : null;
    };
    return {
      id: s._id,
      status: s.status,
      legalName: s.legalName,
      dateOfBirth: s.dateOfBirth,
      country: s.country,
      addressLine: s.addressLine,
      city: s.city,
      postalCode: s.postalCode ?? null,
      idType: s.idType,
      submittedAt: s.submittedAt,
      reviewedAt: s.reviewedAt ?? null,
      reviewer: reviewer && { username: reviewer.username },
      rejectionReason: s.rejectionReason ?? null,
      files: {
        idFront: await fileMeta(s.idFrontId),
        idBack: await fileMeta(s.idBackId),
        proofOfAddress: await fileMeta(s.proofOfAddressId),
      },
      user: user && {
        id: user._id,
        username: user.username,
        email: user.email,
        status: user.status,
        kycStatus: user.kycStatus,
        memberSince: user._creationTime,
        country: user.country ?? null,
      },
      history: history
        .filter((h) => h._id !== s._id)
        .map((h) => ({ id: h._id, status: h.status, submittedAt: h.submittedAt, rejectionReason: h.rejectionReason ?? null })),
    };
  },
});

/** Used by the /kyc/file HTTP route: admin check + the storage id of one document. */
/**
 * Admin access to one KYC document (served by the /kyc/file HTTP route). Every view is written
 * to the audit log (plan risk #3: access logging), at most once per admin and document per 10 minutes.
 */
export const fileForAdmin = internalMutation({
  args: { id: v.id("kycSubmissions"), doc: docV },
  handler: async (ctx, { id, doc }) => {
    const auth = await getAuth(ctx);
    if (!auth || auth.session.kind !== "admin") return null;
    try {
      await requireAdmin(ctx);
    } catch {
      return null;
    }
    const s = await ctx.db.get(id);
    if (!s) return null;
    const storageId = doc === "idFront" ? s.idFrontId : doc === "idBack" ? s.idBackId : s.proofOfAddressId;
    if (!storageId) return null;
    const now = Date.now();
    const recent = await ctx.db
      .query("auditLog")
      .withIndex("by_actor_at", (q) => q.eq("actorId", auth.user._id).gte("at", now - 10 * 60_000))
      .filter((q) => q.and(q.eq(q.field("action"), "kyc.view_document"), q.eq(q.field("entityId"), `${id}:${doc}`)))
      .first();
    if (!recent) {
      await ctx.db.insert("auditLog", {
        actorType: "admin",
        actorId: auth.user._id,
        action: "kyc.view_document",
        entityType: "kycSubmission",
        entityId: `${id}:${doc}`,
        after: { userId: s.userId, doc },
        at: now,
      });
    }
    return storageId;
  },
});

async function loadPendingForReview(ctx: MutationCtx, id: Id<"kycSubmissions">) {
  const auth = await requireAdmin(ctx);
  const s = await ctx.db.get(id);
  if (!s) fail("NOT_FOUND", "Submission not found.");
  if (s.status !== "pending") fail("ALREADY_REVIEWED", "This submission has already been reviewed.");
  if (auth.admin.linkedUserIds.includes(s.userId) || auth.user._id === s.userId) {
    fail("CONFLICT_OF_INTEREST", "You can't review your own account.");
  }
  const user = await ctx.db.get(s.userId);
  if (!user) fail("NOT_FOUND", "User not found.");
  return { auth, s, user };
}

export const approve = mutation({
  args: { id: v.id("kycSubmissions") },
  handler: async (ctx, { id }) => {
    const { auth, s, user } = await loadPendingForReview(ctx, id);
    const now = Date.now();
    await ctx.db.patch(s._id, { status: "approved", reviewedBy: auth.user._id, reviewedAt: now });
    // Tier 1 is granted on KYC approval (plan §1); never lower an existing tier.
    await ctx.db.patch(user._id, { kycStatus: "approved", kycApprovedAt: now, tier: Math.max(user.tier, 1), updatedAt: now });
    await ctx.db.insert("auditLog", {
      actorType: "admin",
      actorId: auth.user._id,
      action: "kyc.approve",
      entityType: "kycSubmission",
      entityId: s._id,
      before: { status: "pending", kycStatus: user.kycStatus, tier: user.tier },
      after: { status: "approved", kycStatus: "approved", tier: Math.max(user.tier, 1) },
      at: now,
    });
    await notify(ctx, user._id, "kyc_approved", "You're verified", "Your identity has been verified. You can now trade.");
    await sendEmail(ctx, user, emails.kycApproved(`${appUrl()}/app/transactions/new`, user.antiPhishingCode));
  },
});

export const reject = mutation({
  args: { id: v.id("kycSubmissions"), reason: v.string() },
  handler: async (ctx, { id, reason }) => {
    const text = reason.trim();
    if (text.length < REJECTION_REASON.min || text.length > REJECTION_REASON.max) {
      fail("INVALID", `Give the user a reason of ${REJECTION_REASON.min}–${REJECTION_REASON.max} characters.`);
    }
    const { auth, s, user } = await loadPendingForReview(ctx, id);
    const now = Date.now();
    await ctx.db.patch(s._id, { status: "rejected", reviewedBy: auth.user._id, reviewedAt: now, rejectionReason: text });
    await ctx.db.patch(user._id, { kycStatus: "rejected", updatedAt: now });
    await ctx.db.insert("auditLog", {
      actorType: "admin",
      actorId: auth.user._id,
      action: "kyc.reject",
      entityType: "kycSubmission",
      entityId: s._id,
      before: { status: "pending", kycStatus: user.kycStatus },
      after: { status: "rejected", kycStatus: "rejected" },
      reason: text,
      at: now,
    });
    await notify(ctx, user._id, "kyc_rejected", "Verification needs another look", text);
    await sendEmail(ctx, user, emails.kycRejected(text, `${appUrl()}/app/verification`, user.antiPhishingCode));
  },
});
