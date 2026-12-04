import type { MutationCtx } from "../_generated/server";
import { fail } from "./auth";
import { TIME } from "./constants";
import * as throttle from "./throttle";

/**
 * Per-user limits on actions that send email, notify someone or create storage (M8 hardening).
 * Generous for real use; they stop scripted abuse such as invite spam to arbitrary addresses.
 */
export const RATE = {
  dealSend: { max: 20, window: TIME.HOUR, what: "send deal invites" },
  inviteLink: { max: 10, window: TIME.HOUR, what: "create invite links" },
  terms: { max: 30, window: TIME.HOUR, what: "change terms" },
  chat: { max: 30, window: 5 * TIME.MINUTE, what: "send messages" },
  evidence: { max: 30, window: TIME.HOUR, what: "add evidence" },
  uploadUrl: { max: 60, window: TIME.HOUR, what: "upload files" },
  kycUpload: { max: 20, window: TIME.HOUR, what: "upload documents" },
  avatar: { max: 10, window: TIME.HOUR, what: "change your photo" },
  withdrawal: { max: 10, window: TIME.HOUR, what: "request withdrawals" },
} as const;

export type RateKey = keyof typeof RATE;

/** Consumes one unit for `who`, or fails with RATE_LIMITED. */
export async function rateLimit(ctx: MutationCtx, key: RateKey, who: string) {
  const r = RATE[key];
  if (!(await throttle.consume(ctx, `rl:${key}:${who}`, r.max, r.window))) {
    const mins = Math.round(r.window / TIME.MINUTE);
    fail("RATE_LIMITED", `You can ${r.what} up to ${r.max} times in ${mins >= 60 ? `${mins / 60} hour${mins === 60 ? "" : "s"}` : `${mins} minutes`}. Please wait a little and try again.`);
  }
}
