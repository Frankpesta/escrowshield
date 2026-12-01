/**
 * Money maths. Crypto amounts are integer base units as strings (BigInt in code);
 * USD amounts are integer cents. Never use floats for settlement values.
 */

/** Parse a non-negative decimal string ("1234.5678") into a scaled BigInt. */
export function parseDecimal(value: string, scale: number): bigint {
  const s = value.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Invalid decimal: ${value}`);
  const [int, frac = ""] = s.split(".");
  const padded = (frac + "0".repeat(scale)).slice(0, scale);
  return BigInt(int!) * 10n ** BigInt(scale) + BigInt(padded || "0");
}

/** Format base units as a decimal string, trimming trailing zeros (keeps `minFrac` digits). */
export function formatUnits(units: bigint | string, decimals: number, minFrac = 0): string {
  const v = typeof units === "string" ? BigInt(units) : units;
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const int = abs / base;
  let frac = (abs % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  if (frac.length < minFrac) frac = frac.padEnd(minFrac, "0");
  return `${neg ? "-" : ""}${int}${frac ? `.${frac}` : ""}`;
}

const RATE_SCALE = 18; // precision used for USD-per-unit rates

/**
 * Convert USD cents to crypto base units at `usdPerUnit` (decimal string), rounding UP
 * so the platform never receives less than the USD amount due.
 */
export function usdCentsToUnits(cents: number, usdPerUnit: string, decimals: number): bigint {
  if (!Number.isInteger(cents) || cents < 0) throw new Error("cents must be a non-negative integer");
  const rate = parseDecimal(usdPerUnit, RATE_SCALE); // USD * 10^18 per 1 unit
  if (rate === 0n) throw new Error("rate must be positive");
  // units = cents/100 / rate * 10^decimals  =  cents * 10^(decimals + 18) / (100 * rate)
  const num = BigInt(cents) * 10n ** BigInt(decimals + RATE_SCALE);
  const den = 100n * rate;
  return (num + den - 1n) / den;
}

/** Convert base units to USD cents at `usdPerUnit` (rounded down). Display/limit use only. */
export function unitsToUsdCents(units: bigint | string, usdPerUnit: string, decimals: number): number {
  const v = typeof units === "string" ? BigInt(units) : units;
  const rate = parseDecimal(usdPerUnit, RATE_SCALE);
  const cents = (v * rate * 100n) / 10n ** BigInt(decimals + RATE_SCALE);
  return Number(cents);
}

export function formatUsd(cents: number, opts: { cents?: boolean } = {}): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: opts.cents === false ? 0 : 2,
    maximumFractionDigits: opts.cents === false ? 0 : 2,
  }).format(cents / 100);
}
