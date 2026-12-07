import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { fail } from "./auth";
import { formatUnits, parseDecimal } from "./money";
import { getSetting } from "./settings";
import { feeInUnits, planSettlement, type SettleKind, type SettlePlan } from "./settlement";
import type { TxStatus } from "./transitions";

/** Shared loaders and view helpers for the admin money flow (M5). */

export async function loadAsset(ctx: QueryCtx, key: string): Promise<Doc<"assets">> {
  const asset = await ctx.db
    .query("assets")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (!asset) fail("NOT_FOUND", "Asset not found.");
  return asset;
}

export async function loadTx(ctx: QueryCtx, id: Id<"transactions">): Promise<Doc<"transactions">> {
  const tx = await ctx.db.get(id);
  if (!tx) fail("NOT_FOUND", "Transaction not found.");
  return tx;
}

export async function userBrief(ctx: QueryCtx, id: Id<"users"> | undefined) {
  if (!id) return null;
  const u = await ctx.db.get(id);
  if (!u) return null;
  return { id: u._id, username: u.username, email: u.email, kycStatus: u.kycStatus, tier: u.tier, status: u.status, completedCount: u.completedCount };
}

/** Admin-entered amount in whole coins ("1234.56") → base units. Rejects extra precision. */
export function parseAdminAmount(value: string, decimals: number): bigint {
  const s = value.trim().replace(/,/g, "");
  const re = decimals > 0 ? new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`) : /^\d+$/;
  if (!re.test(s)) fail("INVALID_AMOUNT", `Enter an amount like 1234.56 with at most ${decimals} decimals.`);
  const units = parseDecimal(s, decimals);
  if (units <= 0n) fail("INVALID_AMOUNT", "The amount must be more than zero.");
  return units;
}

export const explorerTx = (asset: Doc<"assets">, hash: string | undefined) => (hash ? asset.explorerTxUrl.replace("{hash}", hash) : null);
export const explorerAddress = (asset: Doc<"assets">, address: string | undefined) =>
  address ? asset.explorerAddressUrl.replace("{address}", address) : null;

/** Which settlement decisions each status allows (mirrors mark_released / mark_refunded). */
export function settleKindsFor(status: TxStatus): SettleKind[] {
  switch (status) {
    case "accepted":
      return ["release"];
    case "disputed":
      return ["release", "refund", "split"];
    case "funded":
    case "delivered":
    case "underpaid":
      return ["refund"];
    default:
      return [];
  }
}

export type SettleContext = {
  asset: Doc<"assets">;
  received: bigint;
  due: bigint;
  feeUnits: bigint;
  tolerancePct: number;
};

export async function settleContext(ctx: QueryCtx, tx: Doc<"transactions">): Promise<SettleContext> {
  const asset = await loadAsset(ctx, tx.assetKey);
  if (!tx.quote) fail("NO_QUOTE", "This deal has no frozen quote.");
  return {
    asset,
    received: BigInt(tx.amountReceived ?? "0"),
    due: BigInt(tx.quote.amountDue),
    feeUnits: feeInUnits(tx.feeUsdCents, tx.quote.usdPerUnit, asset.decimals),
    tolerancePct: await getSetting(ctx, "payments.overpayTolerancePct"),
  };
}

/** Preview of each allowed decision, formatted for display. Split preview is 50/50. */
export async function previewPlans(ctx: QueryCtx, tx: Doc<"transactions">, c: SettleContext) {
  // Two-sided swap: the seller's deposited coins settle too (to the buyer on release, back on refund).
  const dep = tx.sellerDeposit;
  const depReceived = BigInt(dep?.received ?? "0");
  const swapAsset = dep && depReceived > 0n ? await loadAsset(ctx, dep.assetKey) : null;
  const swapFor = (k: SettleKind) => {
    if (!dep || !swapAsset) return null;
    const due = BigInt(dep.amountDue);
    const f = (x: bigint) => formatUnits(x, swapAsset.decimals);
    if (k === "release") return { symbol: swapAsset.symbol, toBuyer: f(due < depReceived ? due : depReceived), toSeller: f(depReceived > due ? depReceived - due : 0n) };
    return { symbol: swapAsset.symbol, toBuyer: "0", toSeller: f(depReceived) };
  };
  const fmt = (p: SettlePlan, k: SettleKind) => ({
    toSeller: formatUnits(p.toSeller, c.asset.decimals),
    toBuyer: formatUnits(p.toBuyer, c.asset.decimals),
    overpayRefund: formatUnits(p.overpayRefund, c.asset.decimals),
    platformFee: formatUnits(p.platformFee, c.asset.decimals),
    swap: swapFor(k),
  });
  const out: Partial<Record<SettleKind, ReturnType<typeof fmt>>> = {};
  if (c.received <= 0n) return out;
  for (const k of settleKindsFor(tx.status)) {
    if (k === "split" && swapAsset) continue; // a swap can't be split once the seller's coins are in
    try {
      out[k] = fmt(planSettlement(k, c, 5_000), k);
    } catch {
      // e.g. release on an underpaid deal: not offered
    }
  }
  return out;
}

export function settlementView(s: Doc<"settlements">, asset: Doc<"assets">) {
  return {
    id: s._id,
    kind: s.kind,
    status: s.status,
    amount: formatUnits(s.amount, asset.decimals),
    /** Legacy rows (before balances) were sent on-chain to this address. */
    destination: s.destination ?? null,
    destinationMemo: s.destinationMemo ?? null,
    destinationUrl: s.destination ? explorerAddress(asset, s.destination) : null,
    recipientId: s.recipientId ?? null,
    reason: s.reason,
    txHash: s.txHash ?? null,
    txUrl: explorerTx(asset, s.txHash),
    networkFee: s.networkFee ? formatUnits(s.networkFee, asset.decimals) : null,
    createdAt: s.createdAt,
    paidAt: s.paidAt ?? null,
  };
}

/** Settlement rows formatted with each row's own asset (a swap settles in two coins). */
export async function viewSettlements(ctx: QueryCtx, rows: Doc<"settlements">[]) {
  const assets = new Map<string, Doc<"assets">>();
  const out = [];
  for (const s of rows) {
    if (!assets.has(s.assetKey)) assets.set(s.assetKey, await loadAsset(ctx, s.assetKey));
    const asset = assets.get(s.assetKey)!;
    out.push({ ...settlementView(s, asset), symbol: asset.symbol });
  }
  return out;
}

/** Spec §10: no admin can act on a transaction they're a party to (via a linked personal account). */
export function assertNotOwnDeal(admin: { admin: Doc<"admins">; user: Doc<"users"> }, tx: Doc<"transactions">) {
  const mine = new Set<string>([admin.user._id, ...admin.admin.linkedUserIds]);
  if ((tx.buyerId && mine.has(tx.buyerId)) || (tx.sellerId && mine.has(tx.sellerId))) {
    fail("OWN_DEAL", "You're a party to this deal, so another admin has to handle it.");
  }
}
