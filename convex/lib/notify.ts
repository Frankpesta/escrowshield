import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { emails, type TxCard } from "./emailTemplates";
import { CHAT_EMAIL_DELAY_MS, emailAllowed, type Prefs } from "./notificationCatalogue";
import { formatUsd } from "./money";
import { STATUS_META } from "./txRules";
import { getSetting } from "./settings";
import * as throttle from "./throttle";
import { TIME } from "./constants";

/** Instant alert emails per alert kind per hour; more than this go to the console feed and digest only. */
export const ALERT_EMAILS_PER_HOUR = 20;

const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

export async function getPrefs(ctx: QueryCtx, userId: Id<"users">): Promise<Prefs | undefined> {
  const row = await ctx.db
    .query("notificationPrefs")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  return row?.prefs;
}

/** Summary card for deal emails (ref, title, amount, asset, status). */
export async function txCard(ctx: QueryCtx, tx: Doc<"transactions">): Promise<TxCard> {
  const asset = await ctx.db
    .query("assets")
    .withIndex("by_key", (q) => q.eq("key", tx.assetKey))
    .unique();
  const meta = STATUS_META[tx.status];
  return {
    ref: tx.ref,
    title: tx.title,
    amount: formatUsd(tx.priceUsdCents),
    asset: asset ? `${asset.symbol} · ${asset.network}` : tx.assetKey,
    status: meta.label,
    tone: meta.tone,
  };
}

/**
 * In-app notification (always) plus email (per the user's preferences, §11).
 * Chat emails are delayed and batched: see notifications.sendChatEmail.
 */
export async function notifyUser(
  ctx: MutationCtx,
  userId: Id<"users"> | undefined,
  n: { type: string; title: string; body: string; txId?: Id<"transactions">; link?: string; email?: boolean },
) {
  if (!userId) return;
  const user = await ctx.db.get(userId);
  if (!user || user.deletedAt) return;
  const link = n.link ?? (n.txId ? `/app/transactions/${n.txId}` : undefined);
  const notificationId = await ctx.db.insert("notifications", {
    userId,
    type: n.type,
    title: n.title,
    body: n.body,
    link,
    txId: n.txId,
    at: Date.now(),
  });
  if (n.email === false) return;
  if (!emailAllowed(n.type, await getPrefs(ctx, userId))) return;
  if (n.type === "chat") {
    await ctx.scheduler.runAfter(CHAT_EMAIL_DELAY_MS, internal.notifications.sendChatEmail, { notificationId });
    return;
  }
  const tx = n.txId ? await ctx.db.get(n.txId) : null;
  const card = tx ? await txCard(ctx, tx) : undefined;
  const mail = emails.txUpdate(n.title, n.body, `${appUrl()}${link ?? "/app"}`, user.antiPhishingCode, card);
  await ctx.scheduler.runAfter(0, internal.email.send, { to: user.email, ...mail });
}

/** Email an address that may not have an account yet (deal invites). */
export async function emailAddress(ctx: MutationCtx, to: string, mail: { subject: string; text: string; html: string }) {
  await ctx.scheduler.runAfter(0, internal.email.send, { to, ...mail });
}

export type AdminAlertKind =
  | "payment_to_confirm"
  | "release_queue"
  | "kyc_submitted"
  | "dispute_opened"
  | "dispute_overdue"
  | "risk_high"
  | "support_ticket"
  | "admin_new_ip"
  | "withdrawal_requested";

/** Who receives admin alert emails: the configured list, or every active admin. */
export async function adminRecipients(ctx: QueryCtx): Promise<{ userIds: Id<"users">[]; emails: string[] }> {
  const admins = (await ctx.db.query("admins").collect()).filter((a) => a.active);
  const userIds = admins.map((a) => a.userId);
  const configured = await getSetting(ctx, "alerts.adminEmails");
  if (configured.length) return { userIds, emails: [...configured] };
  const list: string[] = [];
  for (const id of userIds) {
    const u = await ctx.db.get(id);
    if (u && !u.deletedAt) list.push(u.email);
  }
  return { userIds, emails: list };
}

/**
 * Admin alert (§11 "Admin alerts"): an entry in every active admin's console feed,
 * and an email to the alert list unless instant emails are switched off (the daily digest still runs).
 */
export async function alertAdmins(
  ctx: MutationCtx,
  a: { kind: AdminAlertKind; title: string; body: string; link: string; txId?: Id<"transactions"> },
) {
  const { userIds, emails: to } = await adminRecipients(ctx);
  const now = Date.now();
  for (const userId of userIds) {
    await ctx.db.insert("notifications", { userId, type: `admin.${a.kind}`, title: a.title, body: a.body, link: a.link, txId: a.txId, at: now });
  }
  if (!(await getSetting(ctx, "alerts.instantEmail"))) return;
  // A flood (e.g. scripted contact-form spam) can't flood admin inboxes: the feed and digest still get it.
  if (!(await throttle.consume(ctx, `alerts:email:${a.kind}`, ALERT_EMAILS_PER_HOUR, TIME.HOUR))) return;
  const mail = emails.adminAlert({ title: a.title, body: a.body, url: `${appUrl()}${a.link}` });
  for (const addr of to) await ctx.scheduler.runAfter(0, internal.email.send, { to: addr, ...mail });
}

export { appUrl };
