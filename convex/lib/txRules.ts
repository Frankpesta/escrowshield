import type { Doc } from "../_generated/dataModel";
import type { TxStatus } from "./transitions";

/** Deal input rules and display metadata shared by Convex, the UI and the tests. */

export const TX_LIMITS = {
  title: { min: 3, max: 100 },
  description: { min: 10, max: 5000 },
  message: { max: 1000 },
  deliveryDays: { min: 1, max: 60 },
  chat: { max: 4000 },
  deliveryNotes: { min: 5, max: 5000 },
  files: { maxBytes: 20 * 1024 * 1024, maxPerUpload: 10 },
} as const;

export const ATTACHMENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "application/zip",
] as readonly string[];

export const CATEGORY_LABELS = {
  domains: "Domains & websites",
  digital_goods: "Digital goods",
  online_business: "Online business",
  crypto_swap: "Crypto (P2P swap)",
} as const;
export type Category = keyof typeof CATEGORY_LABELS;

/** One fixed colour map for every status pill (spec §5 UX rules). */
export const STATUS_META: Record<TxStatus, { label: string; tone: "neutral" | "info" | "warning" | "success" | "danger" | "action" }> = {
  draft: { label: "Draft", tone: "neutral" },
  pending_acceptance: { label: "Waiting for the other party", tone: "info" },
  negotiating: { label: "Counter-offer received", tone: "warning" },
  awaiting_payment: { label: "Awaiting payment", tone: "action" },
  payment_submitted: { label: "Payment being verified", tone: "info" },
  underpaid: { label: "Partly paid", tone: "warning" },
  funded: { label: "Payment secured", tone: "success" },
  delivered: { label: "Delivered", tone: "action" },
  accepted: { label: "Accepted, payout processing", tone: "success" },
  disputed: { label: "In dispute", tone: "danger" },
  on_hold: { label: "On hold", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
  refunded: { label: "Refunded", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};

export function validateTermsInput(t: {
  title: string;
  description: string;
  deliveryWindowDays: number;
  category: Category;
  swapDetails?: { assetSymbol: string; network: string; amount: string } | undefined;
}): string | null {
  const title = t.title.trim();
  if (title.length < TX_LIMITS.title.min || title.length > TX_LIMITS.title.max) return "Give the deal a title of 3–100 characters.";
  const d = t.description.trim();
  if (d.length < TX_LIMITS.description.min || d.length > TX_LIMITS.description.max) {
    return "Describe what's being sold in 10–5,000 characters.";
  }
  if (!Number.isInteger(t.deliveryWindowDays) || t.deliveryWindowDays < TX_LIMITS.deliveryDays.min || t.deliveryWindowDays > TX_LIMITS.deliveryDays.max) {
    return "The delivery window must be 1–60 days.";
  }
  if (t.category === "crypto_swap") {
    const s = t.swapDetails;
    if (!s) return "Enter the crypto the seller will send.";
    if (!/^[A-Za-z0-9]{2,10}$/.test(s.assetSymbol.trim())) return "Choose the coin the seller deposits.";
    if (s.network.trim().length < 2 || s.network.trim().length > 40) return "Enter the network the seller sends on.";
    if (!/^\d+(\.\d{1,18})?$/.test(s.amount.trim()) || Number(s.amount) <= 0) return "Enter the amount the seller sends.";
  } else if (t.swapDetails) {
    return "Swap details only apply to crypto swaps.";
  }
  return null;
}

/** Address format check using the asset's own regex (set by admins per network). */
export function isValidAddress(asset: Pick<Doc<"assets">, "addressRegex">, address: string): boolean {
  try {
    return new RegExp(asset.addressRegex).test(address.trim());
  } catch {
    return false;
  }
}

/**
 * The asset's own tx-hash format when set; otherwise EVM chains use 0x-prefixed hashes and
 * Bitcoin/Tron 64 bare hex characters (the original built-in assets).
 */
export function isValidTxHash(asset: Pick<Doc<"assets">, "addressRegex" | "txHashRegex">, hash: string): boolean {
  const h = hash.trim();
  if (asset.txHashRegex) {
    try {
      return new RegExp(asset.txHashRegex).test(h);
    } catch {
      return false;
    }
  }
  return asset.addressRegex.includes("0x") ? /^0x[a-fA-F0-9]{64}$/.test(h) : /^[a-fA-F0-9]{64}$/.test(h);
}

export const PLACEHOLDER_ADDRESS = "SET_IN_ADMIN";

/** Placeholder shown in the tx-hash field, derived from the asset's hash format. */
export function hashPlaceholder(asset: Pick<Doc<"assets">, "addressRegex" | "txHashRegex">): string {
  if (isValidTxHash(asset, `0x${"0".repeat(64)}`)) return "0x…";
  if (isValidTxHash(asset, "0".repeat(64))) return "64 hex characters";
  return "Transaction hash";
}

/**
 * The address a deal should be paid to. Deals copy the asset's address when terms lock, so a
 * payment in progress is never redirected. A deal that locked while the asset still had the
 * placeholder has nothing real to protect, so it follows the asset's address once one is set.
 */
export function payableAddress(
  stored: { address: string; memo?: string },
  asset: Pick<Doc<"assets">, "receivingAddress" | "receivingMemo">,
): { address: string; memo?: string } {
  if (stored.address === PLACEHOLDER_ADDRESS && asset.receivingAddress !== PLACEHOLDER_ADDRESS) {
    return { address: asset.receivingAddress, memo: asset.receivingMemo };
  }
  return stored;
}
