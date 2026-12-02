import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { fail, requireKyc, type AuthedUser } from "./auth";

export type Role = "buyer" | "seller";

export type PartyCtx = AuthedUser & {
  tx: Doc<"transactions">;
  role: Role;
  isCreator: boolean;
  /** The other side's user id, once they have joined the deal. */
  otherId: Id<"users"> | undefined;
};

export function roleOf(tx: Doc<"transactions">, userId: Id<"users">): Role | null {
  if (tx.buyerId === userId) return "buyer";
  if (tx.sellerId === userId) return "seller";
  return null;
}

/**
 * KYC-verified caller who is a party to the transaction. Non-parties get NOT_FOUND,
 * so the existence of other people's deals isn't revealed.
 */
export async function requireParty(ctx: QueryCtx, txId: Id<"transactions">): Promise<PartyCtx> {
  const auth = await requireKyc(ctx);
  const tx = await ctx.db.get(txId);
  const role = tx ? roleOf(tx, auth.user._id) : null;
  if (!tx || !role) fail("NOT_FOUND", "Transaction not found.");
  const otherId = role === "buyer" ? tx.sellerId : tx.buyerId;
  return { ...auth, tx, role, isCreator: tx.creatorId === auth.user._id, otherId };
}

/** Map a party's role to the transition actor names they satisfy. */
export function actorFor(p: Pick<PartyCtx, "role">) {
  return p.role;
}
