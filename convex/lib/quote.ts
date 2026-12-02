import { usdCentsToUnits } from "./money";
import { TIME } from "./constants";

/** Quote rules (plan §2): 15-minute quotes, refused when the price cache is stale. */
export const QUOTE = {
  ttl: 15 * TIME.MINUTE,
  /** Prices refresh every minute. If the newest price is older than this, the feed is down. */
  maxPriceAge: 5 * TIME.MINUTE,
  /** Buyers type or paste these amounts, so keep at most 8 decimals. */
  maxDisplayDecimals: 8,
} as const;

export type Quote = {
  usdPerUnit: string; // decimal string
  amountDue: string; // integer base units
  createdAt: number;
  expiresAt: number;
};

export class QuoteError extends Error {
  constructor(
    public code: "NO_PRICE" | "PRICE_STALE" | "BAD_AMOUNT",
    message: string,
  ) {
    super(message);
  }
}

/** Round base units UP to at most `maxDisplayDecimals`, so the platform never receives less than due. */
export function roundUpForDisplay(units: bigint, decimals: number): bigint {
  const drop = Math.max(0, decimals - QUOTE.maxDisplayDecimals);
  if (drop === 0) return units;
  const step = 10n ** BigInt(drop);
  return ((units + step - 1n) / step) * step;
}

/**
 * Build a binding crypto quote for `usdCents` at the cached price.
 * Throws QuoteError when there is no price or the price is stale.
 */
export function buildQuote(args: {
  usdCents: number;
  decimals: number;
  price: { usd: string; updatedAt: number } | null;
  now: number;
}): Quote {
  const { usdCents, decimals, price, now } = args;
  if (!Number.isInteger(usdCents) || usdCents <= 0) throw new QuoteError("BAD_AMOUNT", "Amount must be positive.");
  if (!price) throw new QuoteError("NO_PRICE", "No live price is available for this asset yet.");
  if (now - price.updatedAt > QUOTE.maxPriceAge) {
    throw new QuoteError("PRICE_STALE", "Live prices are temporarily unavailable. Please try again in a few minutes.");
  }
  const units = roundUpForDisplay(usdCentsToUnits(usdCents, price.usd, decimals), decimals);
  return { usdPerUnit: price.usd, amountDue: units.toString(), createdAt: now, expiresAt: now + QUOTE.ttl };
}

export function isQuoteLive(q: Pick<Quote, "expiresAt">, now: number): boolean {
  return now < q.expiresAt;
}
