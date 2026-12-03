import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../../convex/_generated/api";

export type Receipt = NonNullable<FunctionReturnType<typeof api.receipts.forTx>>;

const usd = (c: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(c / 100);
const date = (ms: number | null) => (ms ? new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "—");

export const SETTLEMENT_LABEL: Record<string, string> = {
  release: "Payout to seller",
  split_release: "Split: payout to seller",
  refund: "Refund to buyer",
  split_refund: "Split: refund to buyer",
  overpay_refund: "Overpayment returned to buyer",
};

/** Rows shared by the on-screen receipt and the PDF, so both always say the same thing. */
export function receiptSections(r: Receipt) {
  const feeLine = r.feePayer === "split" ? "Split 50/50" : r.feePayer === "buyer" ? "Paid by buyer" : "Paid by seller";
  return [
    {
      title: "Deal",
      rows: [
        ["Reference", r.ref],
        ["Item", r.title],
        ["Category", r.category],
        ["Seller", r.seller ? `@${r.seller}` : "—"],
        ["Buyer", r.buyer ? `@${r.buyer}` : "—"],
        ["Outcome", r.status === "completed" ? (r.resolution === "split" ? "Completed (split by dispute decision)" : "Completed: released to seller") : "Refunded to buyer"],
      ],
    },
    {
      title: "Amounts (USD)",
      rows: [
        ["Price", usd(r.priceUsdCents)],
        [`Escrow fee (${feeLine})`, usd(r.feeUsdCents)],
        ["Buyer's share of the fee", usd(r.buyerFeeUsdCents)],
        ["Seller's share of the fee", usd(r.sellerFeeUsdCents)],
        ["Buyer paid", usd(r.priceUsdCents + r.buyerFeeUsdCents)],
      ],
    },
    {
      title: `Payment (${r.asset.symbol} · ${r.asset.network})`,
      rows: [
        ["Received in escrow", r.amountReceived ? `${r.amountReceived} ${r.asset.symbol}` : "—"],
        ["Rate quoted", r.usdPerUnit ? `1 ${r.asset.symbol} = $${Number(r.usdPerUnit).toLocaleString("en-US", { maximumFractionDigits: 6 })}` : "—"],
        ["Payment transaction", r.paymentTxHash ?? "—"],
      ],
    },
    {
      title: "Settlement",
      rows: r.settlements.length
        ? r.settlements.flatMap((s) => [
            [SETTLEMENT_LABEL[s.kind] ?? s.kind, `${s.amount} ${r.asset.symbol}`],
            ...(s.destination ? [["  To your wallet", s.destination]] : []),
            ["  Transaction", s.txHash ?? "—"],
            ["  Sent", date(s.paidAt)],
          ])
        : [["Settlement", "—"]],
    },
    {
      title: "Timeline",
      rows: [
        ["Created", date(r.dates.created)],
        ["Terms agreed", date(r.dates.agreed)],
        ["Payment confirmed", date(r.dates.funded)],
        ["Delivered", date(r.dates.delivered)],
        ["Closed", date(r.dates.closed)],
      ],
    },
  ] as { title: string; rows: [string, string][] }[];
}

/** Builds the receipt PDF in the browser (pdf-lib is loaded only when this runs). */
export async function buildReceiptPdf(r: Receipt): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(`EscrowShield receipt ${r.ref}`);
  doc.setAuthor("EscrowShield");
  doc.setCreationDate(new Date(r.issuedAt));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const navy = rgb(0.043, 0.094, 0.188);
  const muted = rgb(0.39, 0.45, 0.55);
  const emerald = rgb(0.016, 0.471, 0.341);
  const W = 595.28;
  const H = 841.89;
  const M = 48;

  // Standard fonts only cover WinAnsi: replace anything else so drawing never throws.
  const safe = (s: string) => s.replace(/[→]/g, "->").replace(/[^\x20-\x7E -ÿ]/g, "?");

  let page = doc.addPage([W, H]);
  let y = H - M;

  const header = () => {
    page.drawRectangle({ x: 0, y: H - 70, width: W, height: 70, color: navy });
    page.drawText("EscrowShield", { x: M, y: H - 44, size: 18, font: bold, color: rgb(1, 1, 1) });
    page.drawText("Transaction receipt", { x: W - M - font.widthOfTextAtSize("Transaction receipt", 11), y: H - 42, size: 11, font, color: rgb(0.65, 0.95, 0.82) });
    y = H - 100;
  };
  header();

  page.drawText(safe(r.title).slice(0, 70), { x: M, y, size: 16, font: bold, color: navy });
  y -= 18;
  page.drawText(`${r.ref}  ·  issued ${new Date(r.issuedAt).toISOString().slice(0, 10)}  ·  you are the ${r.viewerRole}`, { x: M, y, size: 9, font, color: muted });
  y -= 26;

  const ensure = (need: number) => {
    if (y - need < M + 30) {
      page = doc.addPage([W, H]);
      header();
    }
  };

  /** Wraps at spaces; a single token wider than the line (a hash or address) breaks by character. */
  const wrap = (text: string, f: typeof font, size: number, width: number) => {
    const fits = (t: string) => f.widthOfTextAtSize(t, size) <= width;
    const out: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (fits(next)) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      line = "";
      for (const ch of word) {
        if (fits(line + ch)) line += ch;
        else {
          out.push(line);
          line = ch;
        }
      }
    }
    if (line) out.push(line);
    return out;
  };

  for (const section of receiptSections(r)) {
    ensure(40);
    page.drawText(safe(section.title).toUpperCase(), { x: M, y, size: 8.5, font: bold, color: emerald });
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.88, 0.91, 0.94) });
    y -= 14;
    for (const [label, value] of section.rows) {
      const isHash = /^[0-9a-zA-Z]{30,}$/.test(value);
      const f = isHash ? mono : font;
      const size = isHash ? 8 : 10;
      const lines = wrap(safe(value), f, size, W - M - 230);
      ensure(lines.length * 13 + 4);
      page.drawText(safe(label), { x: M + (label.startsWith("  ") ? 10 : 0), y, size: 10, font, color: muted });
      lines.forEach((l, i) => page.drawText(l, { x: 230, y: y - i * 12, size, font: i === 0 && !isHash ? bold : f, color: navy }));
      y -= Math.max(1, lines.length) * 12 + 6;
    }
    y -= 10;
  }

  const foot = "Amounts in crypto are what was received and sent on-chain. USD amounts are the agreed deal terms. Check transactions on the network's block explorer.";
  for (const p of doc.getPages()) {
    wrap(foot, font, 7.5, W - 2 * M).forEach((l, i) => p.drawText(l, { x: M, y: 34 - i * 10, size: 7.5, font, color: muted }));
  }
  return await doc.save();
}
