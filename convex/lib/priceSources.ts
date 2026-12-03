/**
 * Keyless public price feeds. Coinbase Exchange is primary and Kraken is the
 * fallback. Both return prices as decimal strings, so no float rounding happens
 * before the BigInt maths. Neither needs an API key; their public rate limits
 * (several requests per second per IP) are far above one refresh a minute.
 */

export type PricePoint = { usd: string; change24h?: number; source: "coinbase" | "kraken" };

/** Market tickers for each asset symbol we price. */
export const PRICE_PAIRS: Record<string, { coinbase?: string; kraken?: string }> = {
  BTC: { coinbase: "BTC-USD", kraken: "XBTUSD" },
  ETH: { coinbase: "ETH-USD", kraken: "ETHUSD" },
  USDT: { coinbase: "USDT-USD", kraken: "USDTUSD" },
  // Coinbase has no USDC-USD order book (it converts 1:1), so Kraken is the source.
  USDC: { kraken: "USDCUSD" },
};

const DECIMAL_RE = /^\d+(\.\d+)?$/;

/** Normalise "1.2300" → "1.23"; returns null when not a positive plain decimal. */
export function cleanDecimal(x: unknown): string | null {
  if (typeof x !== "string" || !DECIMAL_RE.test(x)) return null;
  const s = x.includes(".") ? x.replace(/0+$/, "").replace(/\.$/, "") : x;
  const n = s.replace(/^0+(?=\d)/, "");
  return Number(n) > 0 ? n : null;
}

function pctChange(last: string, open: unknown): number | undefined {
  const o = typeof open === "string" ? Number(open) : NaN;
  const l = Number(last);
  if (!(o > 0) || !Number.isFinite(l)) return undefined;
  return ((l - o) / o) * 100;
}

/** Coinbase Exchange `/products/{pair}/stats`: `{ open, last, ... }` over the last 24 hours. */
export function parseCoinbaseStats(body: unknown): PricePoint | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const usd = cleanDecimal(b.last);
  if (!usd) return null;
  return { usd, change24h: pctChange(usd, b.open), source: "coinbase" };
}

/** Kraken `/0/public/Ticker?pair=X`: `{ error: [], result: { <pair>: { c: [last, vol], o: open } } }`. */
export function parseKrakenTicker(body: unknown): PricePoint | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { error?: unknown[]; result?: Record<string, { c?: unknown[]; o?: unknown }> };
  if (Array.isArray(b.error) && b.error.length > 0) return null;
  const first = b.result ? Object.values(b.result)[0] : undefined;
  const usd = cleanDecimal(first?.c?.[0]);
  if (!usd) return null;
  // Kraken's `o` is today's opening price (00:00 UTC), close enough for a display-only change figure.
  return { usd, change24h: pctChange(usd, first?.o), source: "kraken" };
}

const HEADERS = { accept: "application/json", "user-agent": "EscrowShield/1.0 (price refresh)" };

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
}

/**
 * Fetch one asset's USD price: Coinbase first, then Kraken. Uses the asset's own tickers when
 * given (admin-added assets), else the built-in pairs by symbol. Returns null if both fail.
 */
export async function fetchUsdPrice(symbol: string, tickers?: { coinbase?: string; kraken?: string }): Promise<PricePoint | null> {
  const pair = tickers && (tickers.coinbase || tickers.kraken) ? tickers : PRICE_PAIRS[symbol];
  if (!pair) return null;
  const errors: string[] = [];
  if (pair.coinbase) {
    try {
      const p = parseCoinbaseStats(await getJson(`https://api.exchange.coinbase.com/products/${encodeURIComponent(pair.coinbase)}/stats`));
      if (p) return p;
      errors.push("coinbase: bad payload");
    } catch (e) {
      errors.push(`coinbase: ${String(e)}`);
    }
  }
  if (pair.kraken) {
    try {
      const p = parseKrakenTicker(await getJson(`https://api.kraken.com/0/public/Ticker?pair=${encodeURIComponent(pair.kraken)}`));
      if (p) return p;
      errors.push("kraken: bad payload");
    } catch (e) {
      errors.push(`kraken: ${String(e)}`);
    }
  }
  console.warn(`No price for ${symbol}: ${errors.join("; ")}`);
  return null;
}
