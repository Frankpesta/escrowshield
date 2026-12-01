import type { Metadata } from "next";
import { ComparisonTable } from "@/components/marketing/comparison-table";
import { FadeUp } from "@/components/marketing/motion";
import { CtaBand, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "Why use crypto escrow",
  description:
    "Sending crypto directly to a stranger is irreversible. Bank escrow is slow and local. Here's how crypto escrow with human-approved payouts compares.",
  alternates: { canonical: "/why-crypto-escrow" },
};

const POINTS = [
  {
    title: "Crypto payments can't be undone",
    body: "That's great for sellers, and dangerous for buyers. Once you send crypto to a stranger, there's no bank to call. Escrow puts a neutral party in the middle, so neither side has to go first.",
  },
  {
    title: "Bank escrow wasn't built for the internet",
    body: "Traditional escrow is slow, expensive for small deals, and often limited to one country. Digital deals between people in different countries rarely fit.",
  },
  {
    title: "Fully automatic escrow has blind spots",
    body: "Code can check that a payment arrived, but not that a domain is really in your account or a licence key really works. We keep a person in the loop for every payout and refund.",
  },
];

export default function WhyCryptoEscrowPage() {
  return (
    <>
      <PageHero
        eyebrow="Why crypto escrow"
        title="The safest way to pay a stranger in crypto."
        intro="Compare sending crypto directly, using traditional bank escrow, and using EscrowShield."
        breadcrumbs={[{ href: "/why-crypto-escrow", label: "Why crypto escrow" }]}
      />
      <Section>
        <div className="grid gap-5 md:grid-cols-3">
          {POINTS.map((p, i) => (
            <FadeUp key={p.title} delay={i * 0.05} className="rounded-2xl border bg-white p-6">
              <h2 className="font-heading text-xl font-semibold text-navy-900">{p.title}</h2>
              <p className="mt-3 text-muted-foreground">{p.body}</p>
            </FadeUp>
          ))}
        </div>
      </Section>
      <Section tone="surface">
        <SectionHeading eyebrow="Side by side" title="How the options compare." />
        <div className="mt-10">
          <ComparisonTable />
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Bank escrow features vary by provider and country; this table shows typical arrangements.
        </p>
      </Section>
      <CtaBand />
    </>
  );
}
