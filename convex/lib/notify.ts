import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { emails } from "./emailTemplates";

const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

/**
 * In-app notification plus email for a deal event. Per-event preferences arrive in M7;
 * until then every deal event is sent on both channels.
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
  await ctx.db.insert("notifications", { userId, type: n.type, title: n.title, body: n.body, link, txId: n.txId, at: Date.now() });
  if (n.email !== false) {
    const mail = emails.txUpdate(n.title, n.body, `${appUrl()}${link ?? "/app"}`, user.antiPhishingCode);
    await ctx.scheduler.runAfter(0, internal.email.send, { to: user.email, ...mail });
  }
}

/** Email an address that may not have an account yet (deal invites). */
export async function emailAddress(ctx: MutationCtx, to: string, mail: { subject: string; text: string; html: string }) {
  await ctx.scheduler.runAfter(0, internal.email.send, { to, ...mail });
}

export { appUrl };
