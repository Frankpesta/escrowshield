import type { Metadata } from "next";
import Link from "next/link";
import { CtaBand, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "About Es-crow",
  description: "Why Es-crow exists, how we operate, and how to reach us.",
  alternates: { canonical: "/about" },
};

const PRINCIPLES = [
  { title: "People decide when money moves", body: "Automation keeps the record; a person approves every payout and refund." },
  { title: "Say only what's true", body: "No invented statistics, no promises we can't keep. If we don't know something, we say so." },
  { title: "Neutral in every deal", body: "We don't take sides. Disputes are decided on the terms and the evidence." },
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About"
        title="Making deals between strangers safe."
        intro="Crypto lets anyone pay anyone, anywhere. It doesn't stop either side from walking away with the money. Es-crow exists to fix that for digital deals."
        breadcrumbs={[{ href: "/about", label: "About" }]}
      />
      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <div className="space-y-4 text-lg text-muted-foreground">
            <SectionHeading eyebrow="Our mission" title="Trust, without having to trust." />
            <p>
              Buying a domain, a licence or a business from someone you&apos;ve never met shouldn&apos;t require a leap of faith.
              We hold the buyer&apos;s payment, make sure the seller delivers, and only then release the money.
            </p>
            <p>
              Es-crow is built for people who trade digital assets online. Every payment, release, refund and withdrawal is
              checked by a person on our team, and every decision is recorded.
            </p>
          </div>
          <div className="space-y-4">
            <SectionHeading eyebrow="How we operate" title="Accountable by design." />
            <ul className="space-y-3">
              {PRINCIPLES.map((p) => (
                <li key={p.title} className="rounded-2xl border bg-white p-5">
                  <p className="font-heading font-semibold text-navy-900">{p.title}</p>
                  <p className="mt-1 text-muted-foreground">{p.body}</p>
                </li>
              ))}
            </ul>
            <div className="rounded-2xl bg-surface p-5 text-sm text-muted-foreground">
              <p className="font-semibold text-navy-900">Es-crow</p>
              <p className="mt-1">
                Questions?{" "}
                <Link href="/contact" className="font-medium text-emerald-700 hover:underline">
                  Contact us
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
