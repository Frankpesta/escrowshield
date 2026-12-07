import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { fail } from "./auth";

/**
 * The transaction state machine (plan §2). `applyTransition` is the ONLY code that writes
 * `transactions.status`; the UI reads the same table to decide which actions to show.
 */

export type TxStatus = Doc<"transactions">["status"];
export type Actor = "creator" | "counterparty" | "buyer" | "seller" | "party" | "admin" | "system";

export type TransitionName =
  | "send"
  | "counter"
  | "accept_terms"
  | "decline"
  | "cancel"
  | "expire_invite"
  | "expire_payment"
  | "submit_payment"
  | "payment_confirmed"
  | "payment_underpaid"
  | "payment_not_found"
  | "submit_topup"
  | "deliver"
  | "accept_delivery"
  | "swap_deposit_confirmed"
  | "dispute"
  | "hold"
  | "release_hold"
  | "mark_released"
  | "mark_refunded";

type Rule = { from: TxStatus[] | "any_held"; to: TxStatus | "previous"; actors: Actor[] };

export const TRANSITIONS: Record<TransitionName, Rule> = {
  send: { from: ["draft"], to: "pending_acceptance", actors: ["creator"] },
  counter: { from: ["pending_acceptance", "negotiating"], to: "negotiating", actors: ["party"] },
  accept_terms: { from: ["pending_acceptance", "negotiating"], to: "awaiting_payment", actors: ["party"] },
  decline: { from: ["pending_acceptance", "negotiating"], to: "cancelled", actors: ["party"] },
  cancel: { from: ["draft", "pending_acceptance", "negotiating", "awaiting_payment"], to: "cancelled", actors: ["party"] },
  expire_invite: { from: ["pending_acceptance", "negotiating"], to: "expired", actors: ["system"] },
  expire_payment: { from: ["awaiting_payment"], to: "expired", actors: ["system"] },
  submit_payment: { from: ["awaiting_payment"], to: "payment_submitted", actors: ["buyer"] },
  // Admin payment confirmation (M5)
  payment_confirmed: { from: ["payment_submitted", "underpaid"], to: "funded", actors: ["admin"] },
  payment_underpaid: { from: ["payment_submitted"], to: "underpaid", actors: ["admin"] },
  payment_not_found: { from: ["payment_submitted"], to: "awaiting_payment", actors: ["admin"] },
  submit_topup: { from: ["underpaid"], to: "payment_submitted", actors: ["buyer"] },
  deliver: { from: ["funded"], to: "delivered", actors: ["seller"] },
  accept_delivery: { from: ["delivered"], to: "accepted", actors: ["buyer"] },
  // Two-sided swap: once an admin has confirmed the seller's full deposit, the deal is ready to release.
  swap_deposit_confirmed: { from: ["funded"], to: "accepted", actors: ["admin"] },
  dispute: { from: ["funded", "delivered", "accepted"], to: "disputed", actors: ["party"] },
  // "system": automatic hold when a high-risk flag is raised on a deal holding money.
  hold: { from: ["funded", "delivered", "accepted", "disputed"], to: "on_hold", actors: ["admin", "system"] },
  release_hold: { from: ["on_hold"], to: "previous", actors: ["admin"] },
  mark_released: { from: ["accepted", "disputed"], to: "completed", actors: ["admin"] },
  mark_refunded: { from: ["funded", "delivered", "disputed", "underpaid"], to: "refunded", actors: ["admin"] },
};

export const TERMINAL: TxStatus[] = ["completed", "refunded", "cancelled", "expired"];
/** Statuses where escrowed money exists (or is being confirmed). */
export const MONEY_STATUSES: TxStatus[] = ["payment_submitted", "underpaid", "funded", "delivered", "accepted", "disputed", "on_hold"];

export function canTransition(name: TransitionName, status: TxStatus): boolean {
  const rule = TRANSITIONS[name];
  return rule.from === "any_held" ? status === "on_hold" : rule.from.includes(status);
}

/** Does `actor` satisfy the rule's actor list? "party" = either buyer or seller. */
function actorAllowed(rule: Rule, actor: Actor): boolean {
  if (rule.actors.includes(actor)) return true;
  if (rule.actors.includes("party") && ["creator", "counterparty", "buyer", "seller", "party"].includes(actor)) return true;
  return false;
}

export async function applyTransition(
  ctx: MutationCtx,
  tx: Doc<"transactions">,
  name: TransitionName,
  by: { actor: Actor; userId?: Id<"users"> },
  extra: { patch?: Partial<Doc<"transactions">>; data?: Record<string, unknown> } = {},
): Promise<Doc<"transactions">> {
  const rule = TRANSITIONS[name];
  if (!canTransition(name, tx.status)) {
    fail("INVALID_STATE", `This action isn't available while the transaction is ${tx.status.replace(/_/g, " ")}.`);
  }
  if (!actorAllowed(rule, by.actor)) fail("FORBIDDEN", "You can't do that on this transaction.");

  const to: TxStatus = rule.to === "previous" ? (tx.statusBeforeHold ?? fail("INVALID_STATE", "No status to return to.")) : rule.to;
  const now = Date.now();
  const patch: Partial<Doc<"transactions">> = { ...extra.patch, status: to, updatedAt: now };
  if (to === "on_hold") patch.statusBeforeHold = tx.status;
  if (name === "release_hold") patch.statusBeforeHold = undefined;
  await ctx.db.patch(tx._id, patch);
  await ctx.db.insert("txEvents", {
    txId: tx._id,
    type: name,
    fromStatus: tx.status,
    toStatus: to,
    actorType: by.actor === "admin" ? "admin" : by.actor === "system" ? "system" : "user",
    actorId: by.userId,
    data: extra.data,
    at: now,
  });
  return { ...tx, ...patch } as Doc<"transactions">;
}

/** Record a non-status event on the timeline (messages, quote refresh, address set …). */
export async function logEvent(
  ctx: MutationCtx,
  txId: Id<"transactions">,
  type: string,
  by: { actor: "user" | "admin" | "system"; userId?: Id<"users"> },
  data?: Record<string, unknown>,
) {
  await ctx.db.insert("txEvents", { txId, type, actorType: by.actor, actorId: by.userId, data, at: Date.now() });
}
