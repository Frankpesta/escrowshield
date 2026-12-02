import type { MutationCtx } from "../_generated/server";
import { fail, type AuthedAdmin } from "./auth";

/** Append an admin action to the audit log (insert-only; never edited or deleted). */
export async function audit(
  ctx: MutationCtx,
  admin: AuthedAdmin,
  e: { action: string; entityType: string; entityId?: string; before?: unknown; after?: unknown; reason?: string },
) {
  await ctx.db.insert("auditLog", {
    actorType: "admin",
    actorId: admin.user._id,
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId,
    before: e.before,
    after: e.after,
    reason: e.reason,
    ip: admin.session.ip,
    at: Date.now(),
  });
}

/** Admins must give a reason for money and hold actions. */
export function requireReason(reason: string | undefined, min = 5, max = 1000): string {
  const r = (reason ?? "").trim();
  if (r.length < min || r.length > max) fail("INVALID", `Give a reason of ${min}–${max} characters.`);
  return r;
}
