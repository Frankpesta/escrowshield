import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildReceiptPdf, receiptSections, type Receipt } from "../../src/components/app/receipt/receipt-pdf";

const base: Receipt = {
  ref: "ES-AB12C",
  title: "example.com domain → full transfer with DNS",
  category: "Domains & websites",
  status: "completed",
  resolution: "release",
  viewerRole: "seller",
  buyer: "bob",
  seller: "alice",
  priceUsdCents: 150_000,
  asset: { symbol: "USDT", network: "Tron (TRC20)" },
  usdPerUnit: "1",
  amountReceived: "1537.5",
  paymentTxHash: "a".repeat(64),
  paymentTxUrl: "https://tronscan.org/#/transaction/" + "a".repeat(64),
  settlements: [
    { kind: "release", to: "seller", amount: "1462.5", symbol: "USDT", toBalance: true, txHash: null, txUrl: null, destination: null, paidAt: 1_796_000_000_000 },
  ],
  dates: { created: 1_795_000_000_000, agreed: 1_795_100_000_000, funded: 1_795_200_000_000, delivered: 1_795_300_000_000, closed: 1_796_000_000_000 },
  issuedAt: 1_796_100_000_000,
};

describe("receipt", () => {
  it("lists the same facts on screen and in the PDF", () => {
    const rows = receiptSections(base).flatMap((s) => s.rows);
    expect(rows).toContainEqual(["Agreed price", "$1,500.00"]);
    // Fees are never shown to users (money model v3).
    expect(rows.some(([k]) => /fee/i.test(k))).toBe(false);
    expect(rows).toContainEqual(["Paid to seller", "1462.5 USDT"]);
    expect(rows).toContainEqual(["  Credited to Es-crow balance", "30 Nov 2026, 00:53 UTC"]);
  });

  it("builds a valid PDF, even with characters the built-in fonts lack", async () => {
    const bytes = await buildReceiptPdf(base);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Es-crow receipt ES-AB12C");
  });

  it("flows onto more pages when there are many settlements", async () => {
    const many = { ...base, settlements: Array.from({ length: 12 }, () => base.settlements[0]) };
    const doc = await PDFDocument.load(await buildReceiptPdf(many));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });
});
