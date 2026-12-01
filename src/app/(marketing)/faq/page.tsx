import type { Metadata } from "next";
import Link from "next/link";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { CtaBand, PageHero, Section } from "@/components/marketing/primitives";
import { getFaq } from "@/lib/content";

export const metadata: Metadata = {
  title: "Frequently asked questions",
  description:
    "Answers to common questions about EscrowShield: supported crypto, who releases funds, disputes, cancellations, fees, identity verification and safety.",
  alternates: { canonical: "/faq" },
};

export default async function FaqPage() {
  const faq = await getFaq();
  return (
    <>
      <PageHero
        eyebrow="FAQ"
        title="Questions, answered."
        intro="Everything people ask us most. For step-by-step guides, visit the help centre."
        breadcrumbs={[{ href: "/faq", label: "FAQ" }]}
      />
      <Section tone="surface">
        <div className="mx-auto max-w-3xl">
          <FaqAccordion items={faq} />
          <p className="mt-8 text-center text-muted-foreground">
            Didn&apos;t find your answer?{" "}
            <Link href="/help" className="font-semibold text-emerald-700 hover:underline">
              Search the help centre
            </Link>{" "}
            or{" "}
            <Link href="/contact" className="font-semibold text-emerald-700 hover:underline">
              contact us
            </Link>
            .
          </p>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
