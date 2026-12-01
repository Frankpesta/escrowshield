import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { Callout, CtaBand, PageHero, Section } from "@/components/marketing/primitives";
import { getEnabledAssets } from "@/lib/content";
import { formatUsdCents } from "@/lib/format";

export const metadata: Metadata = {
  title: "Supported crypto",
  description: "The cryptocurrencies and networks you can use on EscrowShield, with minimum and maximum deal sizes for each.",
  alternates: { canonical: "/supported-crypto" },
};

const TYPICAL: Record<string, string> = {
  "Tron (TRC20)": "About 1 minute",
  "BNB Smart Chain (BEP20)": "Under 1 minute",
  "Ethereum (ERC20)": "A few minutes",
  Ethereum: "A few minutes",
  Bitcoin: "10–60 minutes",
};

export default async function SupportedCryptoPage() {
  const assets = await getEnabledAssets();
  return (
    <>
      <PageHero
        eyebrow="Supported crypto"
        title="Pay and get paid in the coins you already use."
        intro="Every deal is priced in USD and settled in one of the assets below. The list is managed by our team and updates here automatically."
        breadcrumbs={[{ href: "/supported-crypto", label: "Supported crypto" }]}
      />
      <Section>
        <div className="overflow-x-auto rounded-2xl border bg-white">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Supported assets and networks</caption>
            <thead className="bg-navy-900 text-left text-white">
              <tr>
                <th scope="col" className="p-4 font-semibold">Asset</th>
                <th scope="col" className="p-4 font-semibold">Network</th>
                <th scope="col" className="p-4 font-semibold">Min deal</th>
                <th scope="col" className="p-4 font-semibold">Max deal</th>
                <th scope="col" className="p-4 font-semibold">Typical confirmation</th>
              </tr>
            </thead>
            <tbody>
              {assets.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-muted-foreground">No assets are enabled right now.</td>
                </tr>
              )}
              {assets.map((a) => (
                <tr key={a.key} className="border-b last:border-0">
                  <td className="p-4">
                    <span className="font-heading font-semibold text-navy-900">{a.symbol}</span>{" "}
                    <span className="text-muted-foreground">{a.name}</span>
                  </td>
                  <td className="p-4 font-medium">{a.network}</td>
                  <td className="p-4">{formatUsdCents(a.minUsdCents, { whole: true })}</td>
                  <td className="p-4">{formatUsdCents(a.maxUsdCents, { whole: true })}</td>
                  <td className="p-4 text-muted-foreground">{TYPICAL[a.network] ?? "Varies"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          <Callout tone="warning" title="Always match the network">
            <span className="flex gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                The same coin can exist on several networks. USDT on Tron is not the same as USDT on Ethereum. Only send the exact
                coin on the exact network shown on your payment page — other coins or networks will not be credited automatically
                and may be lost.
              </span>
            </span>
          </Callout>
          <Callout title="How confirmation works">
            After you pay and submit your transaction hash, our team checks the payment on the blockchain. Times above are
            typical network speeds; our review follows once the network has confirmed your payment.
          </Callout>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
