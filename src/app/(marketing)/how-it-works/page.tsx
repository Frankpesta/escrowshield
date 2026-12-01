import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Clock, Scale, UserCheck } from "lucide-react";
import { HowItWorksStepper } from "@/components/marketing/how-it-works-stepper";
import { GENERAL_STEPS } from "@/content/steps";
import { FadeUp } from "@/components/marketing/motion";
import { CtaBand, JsonLd, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "How escrow works",
  description:
    "Escrow, explained in five steps: agree terms, the buyer pays EscrowShield in crypto, the seller delivers, the buyer accepts, and our team releases the payout.",
  alternates: { canonical: "/how-it-works" },
};

const SIDES = [
  {
    step: "Agree on terms",
    buyer: "Describe what you're buying, confirm the price in USD and the coin you'll pay with, and set your refund address.",
    seller: "Describe what you're selling and how you'll deliver it, and set the wallet you'll be paid to.",
  },
  {
    step: "Buyer pays EscrowShield",
    buyer: "Send the quoted crypto to the address on your payment page, then click I've paid with the transaction hash.",
    seller: "Wait for Payment secured in your dashboard. Don't deliver before you see it there.",
  },
  {
    step: "Seller delivers",
    buyer: "You're notified when the seller marks the deal delivered, with their proof.",
    seller: "Hand over the product and add proof: transfer confirmations, files, keys or a transaction hash.",
  },
  {
    step: "Buyer checks and accepts",
    buyer: "Check everything against the terms. Accept if it's right, or open a dispute if it isn't.",
    seller: "Answer any questions in the transaction chat. The funds stay locked while the buyer checks.",
  },
  {
    step: "Seller gets paid",
    buyer: "Your part is done. You'll both get a receipt and can rate each other.",
    seller: "Our team reviews the deal and sends your payout. You get the transaction hash by email.",
  },
];

const TIMERS = [
  { name: "Invite response", value: "7 days", body: "If the other side doesn't respond, the invite expires." },
  { name: "Payment window", value: "72 hours", body: "The buyer must pay within this time after terms are agreed." },
  { name: "Price quote", value: "15 minutes", body: "The crypto amount is held for 15 minutes, then refreshes at the live rate." },
  { name: "Delivery window", value: "Set per deal", body: "If the seller doesn't deliver in time, the buyer can cancel for a refund." },
  { name: "Dispute replies", value: "72 hours", body: "Each side has this long to respond to a request from our team." },
];

export default function HowItWorksPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "HowTo",
          name: "How to use EscrowShield crypto escrow",
          step: GENERAL_STEPS.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.title, text: s.body })),
        }}
      />
      <PageHero
        eyebrow="How it works"
        title="Escrow, explained in five steps."
        intro="When you buy from someone you don't know, one of you has to trust the other first. EscrowShield removes that risk. The buyer pays us, the seller delivers, and the money moves only when the deal is done."
        breadcrumbs={[{ href: "/how-it-works", label: "How it works" }]}
      />

      <Section>
        <HowItWorksStepper />
      </Section>

      <Section tone="surface">
        <SectionHeading eyebrow="Step by step" title="What each side does." />
        <div className="mt-10 overflow-hidden rounded-2xl border bg-white">
          <div className="hidden grid-cols-[minmax(0,0.6fr)_1fr_1fr] border-b bg-navy-900 text-sm font-semibold text-white md:grid">
            <div className="p-4">Step</div>
            <div className="p-4">Buyer</div>
            <div className="p-4">Seller</div>
          </div>
          {SIDES.map((s, i) => (
            <div key={s.step} className="grid border-b last:border-0 md:grid-cols-[minmax(0,0.6fr)_1fr_1fr]">
              <div className="p-4 font-heading font-semibold text-navy-900">
                <span className="mr-2 font-mono text-xs text-emerald-700">{i + 1}</span>
                {s.step}
              </div>
              <div className="p-4 text-muted-foreground">
                <span className="mb-1 block text-xs font-semibold text-navy-900 md:hidden">Buyer</span>
                {s.buyer}
              </div>
              <div className="p-4 text-muted-foreground">
                <span className="mb-1 block text-xs font-semibold text-navy-900 md:hidden">Seller</span>
                {s.seller}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <FadeUp className="rounded-3xl bg-navy-900 p-8 text-white lg:p-10">
            <BadgeCheck className="size-8 text-emerald-400" />
            <h2 className="mt-5 text-2xl font-bold sm:text-3xl">Why a person, not a script?</h2>
            <p className="mt-4 text-lg text-navy-100">
              Automated escrow is only as safe as its rules. Our team checks every payout against the payment, the delivery
              record and both parties&apos; messages before a single coin moves.
            </p>
            <ul className="mt-6 space-y-3 text-navy-100">
              <li className="flex gap-3">
                <UserCheck className="size-5 shrink-0 text-emerald-400" /> Every trader passes identity verification first.
              </li>
              <li className="flex gap-3">
                <BadgeCheck className="size-5 shrink-0 text-emerald-400" /> Every payment is confirmed by our team before
                delivery starts.
              </li>
              <li className="flex gap-3">
                <BadgeCheck className="size-5 shrink-0 text-emerald-400" /> Every payout and refund is sent by a person, to an
                address locked at the start.
              </li>
            </ul>
          </FadeUp>
          <div>
            <SectionHeading eyebrow="Timers" title="Clear deadlines, so no deal stalls." />
            <dl className="mt-8 divide-y rounded-2xl border bg-white">
              {TIMERS.map((t) => (
                <div key={t.name} className="flex gap-4 p-5">
                  <Clock className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                  <div className="flex-1">
                    <dt className="flex flex-wrap items-baseline justify-between gap-2 font-heading font-semibold text-navy-900">
                      {t.name} <span className="font-mono text-sm font-medium text-emerald-700">{t.value}</span>
                    </dt>
                    <dd className="mt-1 text-sm text-muted-foreground">{t.body}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Section>

      <Section tone="surface">
        <div className="flex flex-col items-start gap-6 rounded-3xl border bg-white p-8 sm:flex-row sm:items-center lg:p-10">
          <Scale className="size-10 shrink-0 text-emerald-600" />
          <div className="flex-1">
            <h2 className="text-2xl font-bold text-navy-900">If something goes wrong</h2>
            <p className="mt-2 text-muted-foreground">
              Either side can open a dispute after payment and before completion. The funds stay locked while our team reviews
              the evidence and decides to release, refund or split.
            </p>
          </div>
          <Link href="/disputes" className="shrink-0 rounded-xl bg-navy-900 px-5 py-3 font-semibold text-white hover:bg-navy-800">
            How disputes work
          </Link>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
