"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Download, ExternalLink, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { buildReceiptPdf, receiptSections, type Receipt } from "./receipt-pdf";

/** Explorer link for hash rows, when the receipt has one. */
function hashUrl(r: Receipt, value: string) {
  if (value === r.paymentTxHash) return r.paymentTxUrl;
  return r.settlements.find((s) => s.txHash === value)?.txUrl ?? null;
}

/** /app/transactions/[id]/receipt: printable receipt with a PDF download (spec §5.10). */
export function ReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const { isAuthenticated } = useConvexAuth();
  const r = useQuery(api.receipts.forTx, isAuthenticated ? { txId: id as Id<"transactions"> } : "skip");
  const [busy, setBusy] = useState(false);

  async function download() {
    if (!r) return;
    setBusy(true);
    try {
      const bytes = await buildReceiptPdf(r);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `EscrowShield-receipt-${r.ref}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      toast.error("Couldn't create the PDF. Try Print → Save as PDF instead.");
    } finally {
      setBusy(false);
    }
  }

  if (r === null) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border bg-white p-8 text-center">
        <p className="font-medium text-navy-900">No receipt yet</p>
        <p className="mt-1 text-sm text-muted-foreground">Receipts are ready once the deal is completed or refunded.</p>
        <Button asChild variant="outline" className="mt-4">
          <Link href={`/app/transactions/${id}`}>Back to the deal</Link>
        </Button>
      </div>
    );
  }
  if (!r) return <Skeleton className="mx-auto h-[640px] w-full max-w-3xl rounded-2xl" />;

  return (
    <div className="mx-auto max-w-3xl space-y-4 print:max-w-none">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/app/transactions/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-navy-900">
          <ArrowLeft className="size-4" /> Back to the deal
        </Link>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="size-4" /> Print
          </Button>
          <Button onClick={() => void download()} disabled={busy} className="bg-emerald-600 text-white hover:bg-emerald-700">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download PDF
          </Button>
        </div>
      </div>

      <article className="overflow-hidden rounded-2xl border bg-white print:rounded-none print:border-0">
        <header className="flex items-center justify-between bg-navy-950 px-6 py-5 text-white print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]">
          <Logo href="/app" />
          <p className="text-sm text-emerald-200">Transaction receipt</p>
        </header>
        <div className="space-y-8 p-6 sm:p-8">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">{r.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              <span className="font-mono">{r.ref}</span> · issued {new Date(r.issuedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} · you are the {r.viewerRole}
            </p>
          </div>
          {receiptSections(r).map((s) => (
            <section key={s.title} className="break-inside-avoid">
              <h2 className="border-b pb-2 text-xs font-semibold tracking-wider text-emerald-700 uppercase">{s.title}</h2>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[220px_1fr]">
                {s.rows.map(([k, v], i) => {
                  const hash = /^[0-9a-zA-Z]{30,}$/.test(v);
                  const url = hash ? hashUrl(r, v) : null;
                  return (
                    <div key={i} className="contents">
                      <dt className={cn("text-muted-foreground", k.startsWith("  ") && "sm:pl-4")}>{k.trim()}</dt>
                      <dd className={cn("min-w-0 font-medium text-navy-900", hash && "font-mono text-xs break-all")}>
                        {url ? (
                          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 hover:text-emerald-700">
                            {v} <ExternalLink className="mt-0.5 size-3 shrink-0 print:hidden" />
                          </a>
                        ) : (
                          v
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ))}
          <p className="border-t pt-4 text-xs text-muted-foreground">
            Amounts in crypto are what was received and sent on-chain. USD amounts are the agreed deal terms. You can check every transaction on the network&apos;s block explorer.
          </p>
        </div>
      </article>
    </div>
  );
}
