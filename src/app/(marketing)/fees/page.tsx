import type { Metadata } from "next";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { FeeCalculator } from "@/components/marketing/fee-calculator";
import { Callout, CtaBand, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { getEnabledAssets, getFeeTiers } from "@/lib/content";
import { formatPct, formatUsdCents, networkShort } from "@/lib/format";
import { computeFees } from "../../../../convex/lib/fees";

export const metadata: Metadata = {
  title: "Fees and calculator",
  description:
    "Know your EscrowShield fee before you start. One percentage based on the deal size, a minimum fee, and you choose who pays: buyer, seller or half each.",
  alternates: { canonical: "/fees" },
};

const FEE_FAQ = [
  { slug: "fee-when-charged", title: "When is the fee charged?", body: "The fee is included in the deal. If the buyer pays it, it's added to what the buyer sends. If the seller pays it, it's taken from the seller's payout. Nothing is charged for deals that are cancelled before payment." },
  { slug: "fee-refund", title: "Is the fee refunded if the deal is cancelled?", body: "If a deal is cancelled before payment, there's no fee. If a paid deal is refunded in full, the buyer gets back what they paid, less network fees for sending the refund." },
  { slug: "fee-change", title: "Can fees change after I agree a deal?", body: "No. The fee is fixed when both sides accept the terms. Rate changes only apply to deals created afterwards." },
  { slug: "fee-hidden", title: "Are there any other charges?", body: "No other EscrowShield charges. Blockchain network fees apply when crypto is sent: your own wallet's fee when you pay, and the network fee deducted from payouts and refunds." },
];

export default async function FeesPage() {
  const [tiersRaw, assets] = await Promise.all([getFeeTiers(), getEnabledAssets()]);
  const tiers = tiersRaw.map((t) => ({ ...t, toUsdCents: t.toUsdCents ?? undefined, effectiveFrom: 0 }));
  const examples = [
    { name: "Small deal", note: "A $300 licence key, buyer pays the fee", price: 30_000, payer: "buyer" as const },
    { name: "Medium deal", note: "A $4,000 domain, fee split 50/50", price: 400_000, payer: "split" as const },
    { name: "Large deal", note: "A $60,000 online business, seller pays the fee", price: 6_000_000, payer: "seller" as const },
  ].map((e) => ({ ...e, fees: computeFees(tiers, e.price, e.payer) }));

  return (
    <>
      <PageHero
        eyebrow="Fees"
        title="Know your fee before you start."
        intro="One percentage based on the size of the deal, agreed by both sides upfront. You choose who pays: the buyer, the seller, or half each."
        breadcrumbs={[{ href: "/fees", label: "Fees" }]}
      />

      <Section>
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <SectionHeading eyebrow="Fee tiers" title="One simple percentage." />
            <div className="mt-8 overflow-hidden rounded-2xl border bg-white">
              <table className="w-full text-sm">
                <thead className="bg-navy-900 text-left text-white">
                  <tr>
                    <th scope="col" className="p-4 font-semibold">Deal size (USD)</th>
                    <th scope="col" className="p-4 font-semibold">Fee</th>
                    <th scope="col" className="p-4 font-semibold">Minimum</th>
                  </tr>
                </thead>
                <tbody>
                  {tiersRaw.map((t) => (
                    <tr key={t.fromUsdCents} className="border-b last:border-0">
                      <td className="p-4 font-medium text-navy-900">
                        {t.toUsdCents === null
                          ? `${formatUsdCents(t.fromUsdCents, { whole: true })} and above`
                          : `${formatUsdCents(t.fromUsdCents, { whole: true })} – ${formatUsdCents(t.toUsdCents - 1, { whole: false })}`}
                      </td>
                      <td className="p-4 font-heading font-semibold text-emerald-700">{formatPct(t.pctBps)}</td>
                      <td className="p-4 text-muted-foreground">{formatUsdCents(t.minFeeUsdCents, { whole: true })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-8 space-y-4 text-muted-foreground">
              <h3 className="font-heading text-lg font-semibold text-navy-900">Who can pay the fee</h3>
              <ul className="list-disc space-y-1.5 pl-5 marker:text-emerald-600">
                <li><strong className="text-navy-900">The buyer</strong> — the fee is added to what the buyer pays.</li>
                <li><strong className="text-navy-900">The seller</strong> — the fee is taken from what the seller receives.</li>
                <li><strong className="text-navy-900">Half each</strong> — split 50/50 between both sides.</li>
              </ul>
              <p>The fee is fixed when both sides accept the terms.</p>
            </div>
          </div>
          <div className="lg:sticky lg:top-24 lg:self-start">
            <FeeCalculator />
          </div>
        </div>
      </Section>

      <Section tone="surface">
        <SectionHeading eyebrow="Worked examples" title="What it looks like in practice." />
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {examples.map((e) => (
            <div key={e.name} className="rounded-2xl border bg-white p-6">
              <p className="font-heading text-lg font-semibold text-navy-900">{e.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{e.note}</p>
              {e.fees && (
                <dl className="mt-5 space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-muted-foreground">Price</dt><dd className="font-semibold">{formatUsdCents(e.fees.priceUsdCents)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Fee ({formatPct(e.fees.pctBps)})</dt><dd className="font-semibold">{formatUsdCents(e.fees.feeUsdCents)}</dd></div>
                  <div className="flex justify-between border-t pt-2"><dt className="text-muted-foreground">Buyer pays</dt><dd className="font-heading font-bold text-navy-900">{formatUsdCents(e.fees.buyerPaysUsdCents)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Seller receives</dt><dd className="font-heading font-bold text-navy-900">{formatUsdCents(e.fees.sellerReceivesUsdCents)}</dd></div>
                </dl>
              )}
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted-foreground">Before blockchain network fees.</p>
      </Section>

      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading eyebrow="Network fees" title="Blockchains charge to move crypto." />
            <p className="mt-4 text-muted-foreground">
              Blockchains charge a small fee to move crypto. It goes to the network, not to us. We show the estimate before you
              pay and deduct the payout network fee from the amount sent, so there are no surprises.
            </p>
            <div className="mt-6">
              <Callout title="Paying from an exchange?">
                Some exchanges deduct their withdrawal fee from the amount you send. Make sure the amount that arrives is at least
                the amount due, or you&apos;ll be asked to top up.
              </Callout>
            </div>
          </div>
          <div>
            <SectionHeading eyebrow="Deal limits" title="Minimum and maximum deal sizes." />
            <div className="mt-8 overflow-hidden rounded-2xl border bg-white">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="p-4 font-medium">Asset</th>
                    <th scope="col" className="p-4 font-medium">Minimum</th>
                    <th scope="col" className="p-4 font-medium">Maximum</th>
                  </tr>
                </thead>
                <tbody>
                  {assets.map((a) => (
                    <tr key={a.key} className="border-b last:border-0">
                      <td className="p-4 font-medium text-navy-900">{a.symbol} <span className="text-muted-foreground">· {networkShort(a.network)}</span></td>
                      <td className="p-4">{formatUsdCents(a.minUsdCents, { whole: true })}</td>
                      <td className="p-4">{formatUsdCents(a.maxUsdCents, { whole: true })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">Your account tier may set a lower limit. Limits rise as you complete deals.</p>
          </div>
        </div>
      </Section>

      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
          <SectionHeading eyebrow="FAQ" title="Questions about fees." />
          <FaqAccordion items={FEE_FAQ} />
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
