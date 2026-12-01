import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Ban, Eye, Globe2, Lock, ScanSearch, UserCheck, Users } from "lucide-react";
import { ComparisonTable } from "@/components/marketing/comparison-table";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { FeeCalculator } from "@/components/marketing/fee-calculator";
import { HowItWorksStepper } from "@/components/marketing/how-it-works-stepper";
import { FadeUp } from "@/components/marketing/motion";
import {
  Container,
  CtaBand,
  JsonLd,
  PrimaryCta,
  Section,
  SectionHeading,
  SecondaryCta,
} from "@/components/marketing/primitives";
import { TransactionPreview } from "@/components/marketing/transaction-preview";
import { USE_CASE_PAGES } from "@/content/usecases";
import { getFaq, getFeeTiers } from "@/lib/content";
import { formatPct, formatUsdCents } from "@/lib/format";

export const metadata: Metadata = {
  title: { absolute: "EscrowShield — Buy or sell digital products safely with crypto escrow" },
  description:
    "EscrowShield holds the buyer's crypto until the seller delivers exactly what was agreed. Domains, digital goods, online businesses and P2P crypto swaps. Every payout approved by a person.",
  alternates: { canonical: "/" },
};

const PROMISES = [
  { icon: Lock, title: "Locked until delivery", body: "The seller is only paid after you're satisfied." },
  { icon: BadgeCheck, title: "Human-approved payouts", body: "No release or refund happens automatically." },
  { icon: Globe2, title: "Borderless by default", body: "Trade across countries without bank delays." },
  { icon: Ban, title: "No chargebacks", body: "Once released, a payment is final for both sides." },
];

const SECURITY = [
  { icon: Users, title: "People in the loop", body: "Every payout is checked against the payment, the delivery record and the chat before it's sent." },
  { icon: UserCheck, title: "Verified traders", body: "Everyone on EscrowShield passes an identity check reviewed by our team before trading." },
  { icon: Lock, title: "Locked payout addresses", body: "Payout and refund addresses are fixed when terms are agreed and can't be changed mid-deal." },
  { icon: Eye, title: "One shared truth", body: "Both sides see the same live timeline: payment, delivery, acceptance and payout." },
];

export default async function HomePage() {
  const [faq, tiers] = await Promise.all([getFaq(6), getFeeTiers()]);
  const lowest = tiers.length ? Math.min(...tiers.map((t) => t.pctBps)) : null;
  const minFee = tiers.length ? Math.min(...tiers.map((t) => t.minFeeUsdCents)) : null;

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "EscrowShield",
          url: process.env.APP_URL ?? "http://localhost:3000",
          description: "Escrow for digital deals paid in crypto, with every payout approved by a person.",
        }}
      />

      {/* 1. Hero with calculator */}
      <section className="bg-hero overflow-hidden text-white">
        <Container className="grid items-center gap-12 py-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:py-24">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-sm text-emerald-200">
              <BadgeCheck className="size-4" /> Every payout reviewed and approved by a real person
            </p>
            <h1 className="mt-6 text-4xl font-bold text-balance sm:text-5xl xl:text-6xl">
              Buy or sell anything digital. Pay in crypto. Never get scammed.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-navy-100">
              EscrowShield holds the buyer&apos;s crypto until the seller delivers exactly what was agreed. No trust
              required between strangers. No chargebacks. No guesswork about where your money is.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <PrimaryCta />
              <SecondaryCta href="/how-it-works">See how it works</SecondaryCta>
            </div>
          </div>
          <FeeCalculator className="border-white/20 shadow-2xl shadow-navy-950/50" />
        </Container>
      </section>

      {/* 2. Promise strip */}
      <section className="border-b bg-white">
        <Container className="grid gap-px py-2 sm:grid-cols-2 lg:grid-cols-4">
          {PROMISES.map((p) => (
            <div key={p.title} className="flex gap-3 px-2 py-6">
              <p.icon className="mt-0.5 size-5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-heading font-semibold text-navy-900">{p.title}</p>
                <p className="text-sm text-muted-foreground">{p.body}</p>
              </div>
            </div>
          ))}
        </Container>
      </section>

      {/* 3. How it works */}
      <Section>
        <SectionHeading eyebrow="How it works" title="Five steps between a stranger and a safe deal." />
        <div className="mt-10">
          <HowItWorksStepper />
        </div>
      </Section>

      {/* 4. Live transaction preview */}
      <section className="bg-hero py-20 text-white lg:py-28">
        <Container className="grid items-center gap-14 lg:grid-cols-2">
          <SectionHeading
            tone="dark"
            eyebrow="Total visibility"
            title="Always know exactly where your money is."
            intro="Every transaction has a live timeline: payment confirmation, delivery proof, acceptance and the moment our team approves your payout. Both sides see the same truth."
          />
          <FadeUp delay={0.1}>
            <TransactionPreview />
          </FadeUp>
        </Container>
      </section>

      {/* 5. Category grid */}
      <Section tone="surface">
        <SectionHeading
          eyebrow="What you can escrow"
          title="Built for digital deals."
          intro="If it's legal and it can be handed over online, you can escrow it."
        />
        <div className="mt-12 grid gap-5 sm:grid-cols-2">
          {USE_CASE_PAGES.map((u, i) => (
            <FadeUp key={u.slug} delay={i * 0.05}>
              <Link
                href={`/escrow/${u.slug}`}
                className="group flex h-full gap-5 rounded-2xl border bg-white p-6 transition-shadow hover:shadow-lg hover:shadow-navy-900/5"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <u.icon className="size-6" />
                </span>
                <span>
                  <span className="block font-heading text-lg font-semibold text-navy-900">{u.name}</span>
                  <span className="mt-1 block text-muted-foreground">{u.tagline}</span>
                  <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
                    Learn more <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </span>
              </Link>
            </FadeUp>
          ))}
        </div>
      </Section>

      {/* 6. Comparison */}
      <Section>
        <SectionHeading eyebrow="Why escrow" title="Why pay through EscrowShield instead of sending crypto directly?" />
        <FadeUp className="mt-10">
          <ComparisonTable />
        </FadeUp>
      </Section>

      {/* 7. Security */}
      <Section tone="surface">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <SectionHeading
              eyebrow="Security"
              title="Built like a vault. Run by people."
              intro="Automation keeps the record. Humans decide when money moves. That combination is what keeps your funds safe."
            />
            <Link href="/security" className="mt-6 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline">
              How we protect funds <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {SECURITY.map((s, i) => (
              <FadeUp key={s.title} delay={i * 0.05} className="rounded-2xl border bg-white p-6">
                <s.icon className="size-6 text-emerald-600" />
                <h3 className="mt-4 font-heading text-lg font-semibold text-navy-900">{s.title}</h3>
                <p className="mt-1 text-muted-foreground">{s.body}</p>
              </FadeUp>
            ))}
          </div>
        </div>
      </Section>

      {/* 8. Fees summary */}
      <Section>
        <div className="grid items-center gap-10 rounded-3xl border bg-white p-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:p-12">
          <div>
            <SectionHeading eyebrow="Fees" title="Simple, upfront pricing." />
            <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
              One percentage based on the size of the deal, agreed by both sides upfront.
              {lowest !== null && minFee !== null && (
                <>
                  {" "}
                  From <strong className="text-navy-900">{formatPct(lowest)}</strong> with a minimum of{" "}
                  <strong className="text-navy-900">{formatUsdCents(minFee, { whole: true })}</strong> per deal.
                </>
              )}{" "}
              You choose who pays: the buyer, the seller, or half each.
            </p>
          </div>
          <Link
            href="/fees"
            className="inline-flex items-center gap-2 justify-self-start rounded-xl bg-navy-900 px-5 py-3 font-semibold text-white hover:bg-navy-800"
          >
            See all fees <ArrowRight className="size-4" />
          </Link>
        </div>
      </Section>

      {/* 9. FAQ */}
      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
          <div>
            <SectionHeading eyebrow="FAQ" title="Questions, answered." />
            <Link href="/faq" className="mt-6 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline">
              All questions <ArrowRight className="size-4" />
            </Link>
            <div className="mt-8 hidden items-center gap-3 rounded-2xl border bg-white p-5 lg:flex">
              <ScanSearch className="size-6 shrink-0 text-emerald-600" />
              <p className="text-sm text-muted-foreground">
                Can&apos;t find it?{" "}
                <Link href="/help" className="font-semibold text-emerald-700 hover:underline">
                  Search the help centre
                </Link>
              </p>
            </div>
          </div>
          <FaqAccordion items={faq} />
        </div>
      </Section>

      {/* 10. CTA */}
      <CtaBand />
    </>
  );
}
