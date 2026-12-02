import { describe, expect, it } from "vitest";
import { cleanDecimal, parseCoinbaseStats, parseKrakenTicker } from "../../convex/lib/priceSources";
import { buildQuote, QUOTE, QuoteError, roundUpForDisplay } from "../../convex/lib/quote";
import { ageOn, validateKycDetails, validateKycFile } from "../../convex/lib/kycValidation";

describe("price feed parsing", () => {
  it("cleans decimals and rejects junk", () => {
    expect(cleanDecimal("59646.1300")).toBe("59646.13");
    expect(cleanDecimal("0.99880000")).toBe("0.9988");
    expect(cleanDecimal("100")).toBe("100");
    expect(cleanDecimal("0")).toBeNull();
    expect(cleanDecimal("1e5")).toBeNull();
    expect(cleanDecimal(42)).toBeNull();
  });

  it("parses Coinbase stats with a 24h change", () => {
    const p = parseCoinbaseStats({ open: "100", last: "110.50", high: "1", low: "1", volume: "1" });
    expect(p).toMatchObject({ usd: "110.5", source: "coinbase" });
    expect(p!.change24h).toBeCloseTo(10.5);
    expect(parseCoinbaseStats({ message: "NotFound" })).toBeNull();
  });

  it("parses Kraken tickers and surfaces errors as null", () => {
    const p = parseKrakenTicker({ error: [], result: { XXBTZUSD: { c: ["60000.1", "0.1"], o: "59000" } } });
    expect(p).toMatchObject({ usd: "60000.1", source: "kraken" });
    expect(parseKrakenTicker({ error: ["EQuery:Unknown asset pair"] })).toBeNull();
  });
});

describe("quote service", () => {
  const now = 1_800_000_000_000;

  it("quotes USD cents in base units, rounded up to 8 decimals, valid 15 minutes", () => {
    const q = buildQuote({ usdCents: 150_000, decimals: 8, price: { usd: "59646.13", updatedAt: now }, now });
    expect(q.amountDue).toBe("2514833"); // 0.02514833 BTC ≥ $1,500
    expect(q.expiresAt - q.createdAt).toBe(QUOTE.ttl);
    // 18-decimal assets are rounded up to 8 decimals so the amount can be typed.
    const e = buildQuote({ usdCents: 100, decimals: 18, price: { usd: "3", updatedAt: now }, now });
    expect(BigInt(e.amountDue) % 10n ** 10n).toBe(0n);
    expect(BigInt(e.amountDue) * 3n).toBeGreaterThanOrEqual(10n ** 18n);
  });

  it("refuses missing or stale prices", () => {
    expect(() => buildQuote({ usdCents: 100, decimals: 6, price: null, now })).toThrow(QuoteError);
    const stale = { usd: "1", updatedAt: now - QUOTE.maxPriceAge - 1 };
    expect(() => buildQuote({ usdCents: 100, decimals: 6, price: stale, now })).toThrow(/temporarily unavailable/);
  });

  it("never rounds down", () => {
    expect(roundUpForDisplay(1n, 18)).toBe(10n ** 10n);
    expect(roundUpForDisplay(123n, 6)).toBe(123n);
  });
});

describe("KYC validation", () => {
  const now = new Date("2026-12-02T00:00:00Z");
  const base = {
    legalName: "José María O'Neill-Ñúñez",
    dateOfBirth: "2008-12-02",
    country: "ES",
    addressLine: "Calle Mayor 1",
    city: "Madrid",
    idType: "passport" as const,
  };

  it("computes age around birthdays and rejects impossible dates", () => {
    expect(ageOn("2008-12-02", now)).toBe(18);
    expect(ageOn("2008-12-03", now)).toBe(17);
    expect(ageOn("2001-02-29", now)).toBeNull();
  });

  it("accepts an 18-year-old with an accented name, refuses a 17-year-old", () => {
    expect(validateKycDetails(base, now)).toEqual({});
    expect(validateKycDetails({ ...base, dateOfBirth: "2008-12-03" }, now).dateOfBirth).toMatch(/18/);
  });

  it("checks file type and size", () => {
    expect(validateKycFile({ contentType: "application/pdf", size: 1000 })).toBeNull();
    expect(validateKycFile({ contentType: "image/gif", size: 1000 })).toMatch(/JPG/);
    expect(validateKycFile({ contentType: "image/png", size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
    expect(validateKycFile(null)).toMatch(/missing/);
  });
});
