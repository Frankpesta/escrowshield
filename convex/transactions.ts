import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, requireKyc } from "./lib/auth";
import { generateToken, hashToken } from "./lib/crypto";
import { applyTransition, canTransition, MONEY_STATUSES, TERMINAL, type TransitionName } from "./lib/transitions";
import { requireParty, roleOf, type Role } from "./lib/txAccess";
import { appUrl, emailAddress, notifyUser } from "./lib/notify";
import { emails } from "./lib/emailTemplates";
import { assertNewDealsOpen, checkTerms, diffTerms, normalizeTerms, snapshotOf, swapInputV, feePayerV } from "./lib/terms";
import { isValidAddress, TX_LIMITS } from "./lib/txRules";
import { EMAIL_RE } from "./lib/constants";
import { normalizeEmail, normalizeUsername } from "./lib/validation";
import { getSetting } from "./lib/settings";
import { assertWithinPerDeal } from "./lib/tiers";
import { formatUsd } from "./lib/money";
import { category } from "./schema";
import { rateLimit } from "./lib/rateLimit";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

async function newRef(ctx: MutationCtx): Promise<string> {
  for (;;) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const ref = `ES-${[...bytes].map((b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("")}`;
    const clash = await ctx.db
      .query("transactions")
      .withIndex("by_ref", (q) => q.eq("ref", ref))
      .unique();
    if (!clash) return ref;
  }
}

/** Validate and store the caller's own payout (seller) or refund (buyer) address. */
export function addressPatch(role: Role, asset: Doc<"assets">, address: string, memo?: string): Partial<Doc<"transactions">> {
  const a = address.trim();
  if (!isValidAddress(asset, a)) {
    fail("INVALID_ADDRESS", `That isn't a valid ${asset.symbol} address on ${asset.network}.`);
  }
  if (a === asset.receivingAddress) fail("INVALID_ADDRESS", "Use your own wallet address, not EscrowShield's.");
  const m = memo?.trim() || undefined;
  if (m && m.length > 100) fail("INVALID_ADDRESS", "The memo/tag is too long.");
  return role === "seller" ? { sellerPayoutAddress: a, sellerPayoutMemo: m } : { buyerRefundAddress: a, buyerRefundMemo: m };
}

// ───────────────────────── Drafts (wizard autosave) ─────────────────────────

const draftArgs = {
  id: v.optional(v.id("transactions")),
  role: v.union(v.literal("buyer"), v.literal("seller")),
  title: v.optional(v.string()),
  category: v.optional(category),
  description: v.optional(v.string()),
  priceUsdCents: v.optional(v.number()),
  assetKey: v.optional(v.string()),
  feePayer: v.optional(feePayerV),
  deliveryWindowDays: v.optional(v.number()),
  swapDetails: v.optional(swapInputV),
  counterparty: v.optional(v.string()), // email, @username or "" for link-only
  message: v.optional(v.string()),
  myAddress: v.optional(v.string()),
  myMemo: v.optional(v.string()),
  swapReceivingAddress: v.optional(v.string()),
};

function parseCounterparty(raw: string | undefined): { inviteEmail?: string; inviteUsername?: string } {
  const s = (raw ?? "").trim();
  if (!s) return {};
  if (s.includes("@") && !s.startsWith("@")) return { inviteEmail: normalizeEmail(s) };
  return { inviteUsername: normalizeUsername(s.replace(/^@/, "")) };
}

/** Create or update a draft. Only length caps are checked here; `send` validates fully. */
export const saveDraft = mutation({
  args: draftArgs,
  handler: async (ctx, a) => {
    const { user } = await requireKyc(ctx);
    const cap = (s: string | undefined, n: number) => (s === undefined ? undefined : s.slice(0, n));
    const cp = parseCounterparty(a.counterparty);
    const fields = {
      title: cap(a.title, TX_LIMITS.title.max) ?? "",
      category: a.category ?? "digital_goods",
      description: cap(a.description, TX_LIMITS.description.max) ?? "",
      priceUsdCents: a.priceUsdCents && Number.isInteger(a.priceUsdCents) && a.priceUsdCents > 0 ? a.priceUsdCents : 0,
      assetKey: a.assetKey ?? "",
      feePayer: a.feePayer ?? "buyer",
      deliveryWindowDays: a.deliveryWindowDays ?? 7,
      swapDetails: a.category === "crypto_swap" && a.swapDetails ? { ...a.swapDetails, buyerReceivingAddress: cap(a.swapReceivingAddress, 200) } : undefined,
      inviteEmail: cp.inviteEmail,
      inviteUsername: cp.inviteUsername,
      inviteMessage: cap(a.message, TX_LIMITS.message.max),
      // Unvalidated until send; addresses are only ever *used* after lock.
      ...(a.role === "seller"
        ? { sellerPayoutAddress: cap(a.myAddress, 200), sellerPayoutMemo: cap(a.myMemo, 100) }
        : { buyerRefundAddress: cap(a.myAddress, 200), buyerRefundMemo: cap(a.myMemo, 100) }),
      updatedAt: Date.now(),
    };
    if (a.id) {
      const tx = await ctx.db.get(a.id);
      if (!tx || tx.creatorId !== user._id || tx.status !== "draft") fail("NOT_FOUND", "Draft not found.");
      const roleIds = a.role === "buyer" ? { buyerId: user._id, sellerId: undefined } : { sellerId: user._id, buyerId: undefined };
      await ctx.db.patch(a.id, { ...fields, ...roleIds, creatorRole: a.role });
      return a.id;
    }
    const id = await ctx.db.insert("transactions", {
      ...fields,
      ref: await newRef(ctx),
      status: "draft",
      creatorId: user._id,
      creatorRole: a.role,
      buyerId: a.role === "buyer" ? user._id : undefined,
      sellerId: a.role === "seller" ? user._id : undefined,
      feeUsdCents: 0,
      buyerFeeUsdCents: 0,
      sellerFeeUsdCents: 0,
      currentTermsVersion: 0,
      refundDue: false,
      flags: [],
    });
    await ctx.db.insert("txEvents", { txId: id, type: "created", toStatus: "draft", actorType: "user", actorId: user._id, at: Date.now() });
    return id;
  },
});

export const deleteDraft = mutation({
  args: { id: v.id("transactions") },
  handler: async (ctx, { id }) => {
    const { user } = await requireKyc(ctx);
    const tx = await ctx.db.get(id);
    if (!tx || tx.creatorId !== user._id || tx.status !== "draft") fail("NOT_FOUND", "Draft not found.");
    for (const e of await ctx.db.query("txEvents").withIndex("by_tx_at", (q) => q.eq("txId", id)).collect()) await ctx.db.delete(e._id);
    for (const att of await ctx.db.query("attachments").withIndex("by_tx_purpose", (q) => q.eq("txId", id)).collect()) {
      await ctx.storage.delete(att.storageId);
      await ctx.db.delete(att._id);
    }
    await ctx.db.delete(id);
  },
});

/**
 * Validate a draft fully, create terms version 1 and invite the counterparty.
 * Returns the invite link once (only its hash is stored).
 */
export const send = mutation({
  args: { id: v.id("transactions") },
  handler: async (ctx, { id }) => {
    const { user } = await requireKyc(ctx);
    await assertNewDealsOpen(ctx);
    const tx = await ctx.db.get(id);
    if (!tx || tx.creatorId !== user._id) fail("NOT_FOUND", "Draft not found.");
    await rateLimit(ctx, "dealSend", user._id);
    const terms = normalizeTerms(snapshotOf(tx));
    const { asset, fees } = await checkTerms(ctx, terms);
    await assertWithinPerDeal(ctx, user, terms.priceUsdCents);
    const role = tx.creatorRole;

    const myAddress = role === "seller" ? tx.sellerPayoutAddress : tx.buyerRefundAddress;
    if (!myAddress) fail("INVALID_ADDRESS", role === "seller" ? "Enter the wallet you'll be paid to." : "Enter the wallet for refunds.");
    const addrPatch = addressPatch(role, asset, myAddress, role === "seller" ? tx.sellerPayoutMemo : tx.buyerRefundMemo);
    if (role === "buyer" && terms.category === "crypto_swap") {
      const recv = tx.swapDetails?.buyerReceivingAddress?.trim();
      if (!recv || recv.length < 10) fail("INVALID_ADDRESS", "Enter the wallet where you'll receive the seller's crypto.");
    }

    // Resolve the counterparty.
    let otherId: Id<"users"> | undefined;
    let inviteEmail = tx.inviteEmail;
    if (tx.inviteUsername) {
      const other = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", tx.inviteUsername!))
        .unique();
      if (!other || other.deletedAt || other.isAdminAccount || other.status === "banned") fail("INVALID", `We couldn't find @${tx.inviteUsername}.`);
      if (other._id === user._id) fail("INVALID", "You can't open a deal with yourself.");
      otherId = other._id;
      inviteEmail = undefined;
    } else if (inviteEmail) {
      if (!EMAIL_RE.test(inviteEmail)) fail("INVALID", "Enter a valid email address for the other party.");
      if (inviteEmail === user.email) fail("INVALID", "You can't open a deal with yourself.");
    }

    const now = Date.now();
    const inviteDays = await getSetting(ctx, "timers.inviteDays");
    const token = generateToken();
    await ctx.db.insert("termsVersions", {
      txId: tx._id,
      version: 1,
      proposedBy: user._id,
      snapshot: terms,
      message: tx.inviteMessage,
      status: "proposed",
      at: now,
    });
    await applyTransition(ctx, tx, "send", { actor: "creator", userId: user._id }, {
      patch: {
        ...terms,
        ...addrPatch,
        swapDetails: terms.swapDetails && { ...terms.swapDetails, buyerReceivingAddress: tx.swapDetails?.buyerReceivingAddress?.trim() },
        feeUsdCents: fees.feeUsdCents,
        buyerFeeUsdCents: fees.buyerFeeUsdCents,
        sellerFeeUsdCents: fees.sellerFeeUsdCents,
        currentTermsVersion: 1,
        inviteEmail,
        inviteTokenHash: hashToken(token),
        inviteExpiresAt: now + inviteDays * 86_400_000,
        ...(otherId ? (role === "buyer" ? { sellerId: otherId } : { buyerId: otherId }) : {}),
      },
      data: { to: otherId ? "username" : inviteEmail ? "email" : "link" },
    });

    const inviteUrl = `${appUrl()}/app/invite/${token}`;
    const otherRole = role === "buyer" ? "seller" : "buyer";
    const price = `${formatUsd(terms.priceUsdCents)} in ${asset.symbol}`;
    if (otherId) {
      await notifyUser(ctx, otherId, {
        type: "deal_invite",
        title: `@${user.username} invited you to a deal`,
        body: `You've been invited as the ${otherRole} in "${terms.title}" for ${price}. Review the terms to accept, counter or decline.`,
        txId: tx._id,
      });
    } else if (inviteEmail) {
      await emailAddress(
        ctx,
        inviteEmail,
        emails.dealInvite({ from: user.username, title: terms.title, role: otherRole, price, message: tx.inviteMessage, url: inviteUrl }),
      );
    }
    return { inviteUrl, ref: tx.ref };
  },
});

/** New invite link for a deal nobody has joined yet (the old link stops working). */
export const regenerateInvite = mutation({
  args: { id: v.id("transactions") },
  handler: async (ctx, { id }) => {
    const p = await requireParty(ctx, id);
    if (!p.isCreator || p.otherId || !["pending_acceptance", "negotiating"].includes(p.tx.status)) {
      fail("INVALID_STATE", "This deal has no open invite.");
    }
    await rateLimit(ctx, "inviteLink", p.user._id);
    const token = generateToken();
    const days = await getSetting(ctx, "timers.inviteDays");
    await ctx.db.patch(id, { inviteTokenHash: hashToken(token), inviteExpiresAt: Date.now() + days * 86_400_000 });
    return { inviteUrl: `${appUrl()}/app/invite/${token}` };
  },
});

/** Either party cancels before payment (drafts are deleted instead). */
export const cancel = mutation({
  args: { id: v.id("transactions"), reason: v.string() },
  handler: async (ctx, { id, reason }) => {
    const p = await requireParty(ctx, id);
    const r = reason.trim().slice(0, 500);
    if (r.length < 3) fail("INVALID", "Tell the other party why you're cancelling.");
    await applyTransition(ctx, p.tx, "cancel", { actor: p.role, userId: p.user._id }, { patch: { inviteTokenHash: undefined }, data: { reason: r } });
    await notifyUser(ctx, p.otherId, {
      type: "deal_cancelled",
      title: `Deal cancelled: ${p.tx.title}`,
      body: `@${p.user.username} cancelled the deal. Reason: ${r}`,
      txId: id,
    });
  },
});

// ───────────────────────── Reads ─────────────────────────

async function publicUser(ctx: QueryCtx, id: Id<"users"> | undefined) {
  if (!id) return null;
  const u = await ctx.db.get(id);
  if (!u) return null;
  return {
    id: u._id,
    username: u.username,
    displayName: u.displayName ?? null,
    memberSince: u._creationTime,
    completedCount: u.completedCount,
    ratingAvg: u.ratingAvg,
    ratingCount: u.ratingCount,
    verified: u.kycStatus === "approved",
  };
}

/** What the caller can do now. The UI renders exactly these actions. */
export function availableActions(tx: Doc<"transactions">, role: Role, isCreator: boolean, lastProposerIsMe: boolean, otherJoined: boolean, now: number) {
  const can = (n: TransitionName) => canTransition(n, tx.status);
  const actions: string[] = [];
  const negotiating = can("accept_terms");
  if (tx.status === "draft" && isCreator) actions.push("edit_draft", "send", "delete_draft");
  if (negotiating && otherJoined && !lastProposerIsMe) actions.push("accept_terms", "counter", "decline");
  if (negotiating && isCreator && !otherJoined) actions.push("share_invite");
  if (can("cancel") && tx.status !== "draft") actions.push("cancel");
  if (role === "buyer" && can("submit_payment")) actions.push("pay");
  if (role === "seller" && can("deliver")) actions.push("deliver");
  if (role === "buyer" && can("accept_delivery")) actions.push("accept_delivery");
  if (can("dispute")) actions.push("dispute");
  if (role === "buyer" && tx.status === "funded" && tx.deliveryDeadline && now > tx.deliveryDeadline && !tx.cancelRequest) {
    actions.push("request_cancel");
  }
  if (tx.status !== "draft" && otherJoined) actions.push("chat");
  return actions;
}

export const get = query({
  args: { id: v.id("transactions") },
  handler: async (ctx, { id }) => {
    const p = await requireParty(ctx, id).catch((e: unknown) => {
      if ((e as { data?: { code?: string } }).data?.code === "NOT_FOUND") return null;
      throw e;
    });
    if (!p) return null;
    const { tx, role, isCreator, otherId, user } = p;
    const versions = await ctx.db
      .query("termsVersions")
      .withIndex("by_tx_version", (q) => q.eq("txId", id))
      .collect();
    const latest = versions.at(-1);
    const prev = versions.at(-2);
    const events = await ctx.db
      .query("txEvents")
      .withIndex("by_tx_at", (q) => q.eq("txId", id))
      .collect();
    const delivery = await ctx.db
      .query("deliveries")
      .withIndex("by_tx", (q) => q.eq("txId", id))
      .order("desc")
      .first();
    const dispute = await ctx.db
      .query("disputes")
      .withIndex("by_tx", (q) => q.eq("txId", id))
      .order("desc")
      .first();
    const asset = await ctx.db
      .query("assets")
      .withIndex("by_key", (q) => q.eq("key", tx.assetKey))
      .unique();
    const actorNames = new Map<string, string>();
    for (const e of events) {
      if (e.actorId && !actorNames.has(e.actorId)) actorNames.set(e.actorId, (await ctx.db.get(e.actorId))?.username ?? "user");
    }
    const deliveryFiles = delivery
      ? await Promise.all(
          delivery.proofAttachmentIds.map(async (aid) => {
            const a = await ctx.db.get(aid);
            return a && { id: a._id, fileName: a.fileName, size: a.size, mime: a.mime, url: await ctx.storage.getUrl(a.storageId) };
          }),
        )
      : [];
    const now = Date.now();
    const mineAddress = role === "seller" ? tx.sellerPayoutAddress : tx.buyerRefundAddress;
    return {
      id: tx._id,
      ref: tx.ref,
      status: tx.status,
      role,
      isCreator,
      terms: snapshotOf(tx),
      fees: { feeUsdCents: tx.feeUsdCents, buyerFeeUsdCents: tx.buyerFeeUsdCents, sellerFeeUsdCents: tx.sellerFeeUsdCents },
      asset: asset && { key: asset.key, symbol: asset.symbol, network: asset.network, decimals: asset.decimals, explorerTxUrl: asset.explorerTxUrl, addressRegex: asset.addressRegex },
      swapReceivingAddress: tx.swapDetails?.buyerReceivingAddress ?? null,
      myAddress: mineAddress ?? null,
      myMemo: (role === "seller" ? tx.sellerPayoutMemo : tx.buyerRefundMemo) ?? null,
      // Counterparty's locked address is shown only after lock (both sides see the locked record).
      lockedAddresses:
        tx.status !== "draft" && !["pending_acceptance", "negotiating"].includes(tx.status)
          ? { sellerPayout: tx.sellerPayoutAddress ?? null, buyerRefund: tx.buyerRefundAddress ?? null }
          : null,
      draft:
        tx.status === "draft"
          ? {
              counterparty: tx.inviteUsername ? `@${tx.inviteUsername}` : (tx.inviteEmail ?? ""),
              message: tx.inviteMessage ?? "",
            }
          : null,
      inviteEmail: !otherId ? (tx.inviteEmail ?? null) : null,
      inviteExpiresAt: tx.inviteExpiresAt ?? null,
      paymentDeadline: tx.paymentDeadline ?? null,
      deliveryDeadline: tx.deliveryDeadline ?? null,
      paymentTxHash: tx.paymentTxHash ?? null,
      quote: tx.quote ?? null,
      amountReceived: tx.amountReceived ?? null,
      payoutTxHash: tx.payoutTxHash ?? null,
      refundTxHash: tx.refundTxHash ?? null,
      cancelRequest: tx.cancelRequest ? { byMe: tx.cancelRequest.by === user._id, at: tx.cancelRequest.at, reason: tx.cancelRequest.reason } : null,
      me: await publicUser(ctx, user._id),
      other: await publicUser(ctx, otherId),
      currentVersion: latest && {
        version: latest.version,
        byMe: latest.proposedBy === user._id,
        message: latest.message ?? null,
        at: latest.at,
        changes: prev ? diffTerms(prev.snapshot, latest.snapshot) : [],
        previous: prev ? prev.snapshot : null,
      },
      versions: versions.map((x) => ({ version: x.version, byMe: x.proposedBy === user._id, status: x.status, at: x.at, message: x.message ?? null })),
      delivery: delivery && {
        method: delivery.method,
        notes: delivery.notes,
        txHash: delivery.txHash ?? null,
        at: delivery.markedAt,
        files: deliveryFiles.filter((f): f is NonNullable<typeof f> => !!f),
      },
      dispute: dispute && { reason: dispute.reason, description: dispute.description, status: dispute.status, byMe: dispute.openedBy === user._id, at: dispute.openedAt },
      events: events.map((e) => ({
        id: e._id,
        type: e.type,
        from: e.fromStatus ?? null,
        to: e.toStatus ?? null,
        actor: e.actorType === "user" ? (e.actorId === user._id ? "you" : `@${actorNames.get(e.actorId!) ?? "user"}`) : e.actorType === "admin" ? "EscrowShield" : "system",
        data: e.type === "cancel" || e.type === "decline" ? e.data : null,
        at: e.at,
      })),
      actions: availableActions(tx, role, isCreator, latest?.proposedBy === user._id, !!otherId, now),
      updatedAt: tx.updatedAt,
    };
  },
});

type ListTab = "action" | "active" | "completed" | "cancelled" | "drafts";

/** The next step is the caller's (used for "Needs action" and the sidebar badge). */
export function needsMe(tx: Doc<"transactions">, userId: Id<"users">, lastProposer: Id<"users"> | undefined): boolean {
  const role = roleOf(tx, userId);
  if (!role) return false;
  switch (tx.status) {
    case "draft":
      return false;
    case "pending_acceptance":
    case "negotiating":
      return !!lastProposer && lastProposer !== userId && !!(role === "buyer" ? tx.sellerId : tx.buyerId);
    case "awaiting_payment":
    case "underpaid":
      return role === "buyer";
    case "funded":
      return role === "seller";
    case "delivered":
      return role === "buyer";
    default:
      return false;
  }
}

async function myTransactions(ctx: QueryCtx, userId: Id<"users">) {
  const [asBuyer, asSeller] = await Promise.all([
    ctx.db.query("transactions").withIndex("by_buyer_status", (q) => q.eq("buyerId", userId)).take(1000),
    ctx.db.query("transactions").withIndex("by_seller_status", (q) => q.eq("sellerId", userId)).take(1000),
  ]);
  return [...asBuyer, ...asSeller].sort((a, b) => b.updatedAt - a.updatedAt);
}

async function lastProposerOf(ctx: QueryCtx, tx: Doc<"transactions">) {
  if (!["pending_acceptance", "negotiating"].includes(tx.status)) return undefined;
  const v = await ctx.db
    .query("termsVersions")
    .withIndex("by_tx_version", (q) => q.eq("txId", tx._id).eq("version", tx.currentTermsVersion))
    .unique();
  return v?.proposedBy;
}

function nextDeadline(tx: Doc<"transactions">): number | null {
  if (["pending_acceptance", "negotiating"].includes(tx.status)) return tx.inviteExpiresAt ?? null;
  if (tx.status === "awaiting_payment") return tx.paymentDeadline ?? null;
  if (tx.status === "funded") return tx.deliveryDeadline ?? null;
  return null;
}

export const list = query({
  args: { tab: v.union(v.literal("action"), v.literal("active"), v.literal("completed"), v.literal("cancelled"), v.literal("drafts"), v.literal("all")) },
  handler: async (ctx, { tab }) => {
    const { user } = await requireKyc(ctx);
    const all = await myTransactions(ctx, user._id);
    const rows = [];
    for (const tx of all) {
      const needs = needsMe(tx, user._id, await lastProposerOf(ctx, tx));
      const bucket: ListTab =
        tx.status === "draft"
          ? "drafts"
          : tx.status === "completed" || tx.status === "refunded"
            ? "completed"
            : tx.status === "cancelled" || tx.status === "expired"
              ? "cancelled"
              : "active";
      if (tab !== "all" && !(tab === "action" ? needs : bucket === tab)) continue;
      const role = roleOf(tx, user._id)!;
      const otherId = role === "buyer" ? tx.sellerId : tx.buyerId;
      const other = otherId ? await ctx.db.get(otherId) : null;
      rows.push({
        id: tx._id,
        ref: tx.ref,
        title: tx.title || "Untitled draft",
        category: tx.category,
        role,
        status: tx.status,
        priceUsdCents: tx.priceUsdCents,
        assetKey: tx.assetKey,
        counterparty: other ? `@${other.username}` : tx.inviteUsername ? `@${tx.inviteUsername}` : (tx.inviteEmail ?? null),
        needsAction: needs,
        nextDeadline: nextDeadline(tx),
        createdAt: tx._creationTime,
        updatedAt: tx.updatedAt,
      });
    }
    return rows;
  },
});

/** Overview KPIs and action cards. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireKyc(ctx);
    const all = await myTransactions(ctx, user._id);
    const actionItems = [];
    let heldForYouUsdCents = 0;
    let payoutsProcessing = 0;
    for (const tx of all) {
      const role = roleOf(tx, user._id)!;
      if (role === "seller" && ["funded", "delivered", "accepted", "disputed", "on_hold"].includes(tx.status)) {
        heldForYouUsdCents += tx.priceUsdCents - tx.sellerFeeUsdCents;
      }
      if (role === "seller" && tx.status === "accepted") payoutsProcessing++;
      if (needsMe(tx, user._id, await lastProposerOf(ctx, tx))) {
        actionItems.push({ id: tx._id, ref: tx.ref, title: tx.title, status: tx.status, role, priceUsdCents: tx.priceUsdCents, assetKey: tx.assetKey, deadline: nextDeadline(tx) });
      }
    }
    return {
      heldForYouUsdCents,
      needsAction: actionItems.length,
      payoutsProcessing,
      completedCount: user.completedCount,
      ratingAvg: user.ratingAvg,
      ratingCount: user.ratingCount,
      actionItems: actionItems.slice(0, 10),
      recent: all
        .filter((t) => t.status !== "draft")
        .slice(0, 5)
        .map((t) => ({ id: t._id, ref: t.ref, title: t.title, status: t.status, role: roleOf(t, user._id)!, priceUsdCents: t.priceUsdCents, assetKey: t.assetKey, updatedAt: t.updatedAt })),
      activeCount: all.filter((t) => !TERMINAL.includes(t.status) && t.status !== "draft").length,
      inEscrowCount: all.filter((t) => MONEY_STATUSES.includes(t.status)).length,
    };
  },
});

/** Sidebar badge. Returns 0 (not an error) for users without KYC. */
export const needsActionCount = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireKyc(ctx).catch(() => null);
    if (!auth) return 0;
    let n = 0;
    for (const tx of await myTransactions(ctx, auth.user._id)) if (needsMe(tx, auth.user._id, await lastProposerOf(ctx, tx))) n++;
    return n;
  },
});

