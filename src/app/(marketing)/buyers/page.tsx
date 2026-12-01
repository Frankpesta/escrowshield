import type { Metadata } from "next";
import Link from "next/link";
import { Guide } from "@/components/marketing/guide";
import { Callout, CtaBand, PageHero, Section } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "Guide for buyers",
  description:
    "A step-by-step guide to buying digital products with crypto through EscrowShield: agreeing terms, paying safely, checking delivery and accepting.",
  alternates: { canonical: "/buyers" },
};

export default function BuyersGuidePage() {
  return (
    <>
      <PageHero
        eyebrow="For buyers"
        title="Buy from strangers without the risk."
        intro="Your crypto waits in escrow until you've checked what you bought. Here's how to get the most protection from every deal."
        breadcrumbs={[{ href: "/buyers", label: "For buyers" }]}
      />
      <Section>
        <Guide
          aside={
            <Callout title="Never pay outside the platform">
              If a seller asks you to pay directly, or sends you an address by chat or email, stop. It&apos;s a scam.
            </Callout>
          }
          sections={[
            {
              id: "before",
              title: "Before you start",
              body: (
                <>
                  <p>
                    Create your account, verify your email and complete identity verification. Our team reviews every
                    submission by hand, so do this before you find the deal you want.
                  </p>
                  <p>
                    Check the seller&apos;s profile: how long they&apos;ve been a member, how many deals they&apos;ve completed and
                    their rating.
                  </p>
                </>
              ),
              checklist: ["Account created and email verified", "Identity verification approved", "Refund wallet ready on the coin and network you'll pay with"],
            },
            {
              id: "terms",
              title: "Agree clear terms",
              body: (
                <>
                  <p>
                    The terms are what our team relies on if anything goes wrong, so be specific. Describe exactly what you&apos;re
                    buying, how it will be delivered, and how long the seller has to deliver.
                  </p>
                  <p>
                    If something isn&apos;t right, propose a change instead of accepting. Every version is kept, so both sides can
                    see what changed.
                  </p>
                </>
              ),
              checklist: [
                "Exact item description, quantity and condition",
                "Delivery method and delivery window",
                "Price in USD and the coin you'll pay with",
                "Who pays the fee",
                "Your refund address on the same network",
              ],
            },
            {
              id: "pay",
              title: "Pay safely",
              body: (
                <>
                  <p>
                    Open the payment page in your dashboard. You&apos;ll see the exact crypto amount, valid for 15 minutes, and
                    the address to pay. Copy the address with the copy button and double-check the network before you send.
                  </p>
                  <p>
                    After sending, click <strong className="text-navy-900">I&apos;ve paid</strong> and paste the transaction
                    hash. Our team confirms the payment and tells the seller to deliver.
                  </p>
                </>
              ),
              checklist: ["Same coin and same network as the payment page", "Amount arriving is at least the amount due", "Transaction hash submitted"],
            },
            {
              id: "check",
              title: "Check the delivery properly",
              body: (
                <>
                  <p>
                    When the seller marks the deal delivered, test everything before you accept: log in, redeem keys, confirm a
                    domain is in your registrar account, or check coins have arrived on-chain.
                  </p>
                  <p>
                    For accounts and businesses, change passwords and recovery details as soon as each asset is yours.
                  </p>
                </>
              ),
            },
            {
              id: "accept",
              title: "Accept — or open a dispute",
              body: (
                <>
                  <p>
                    If everything matches the terms, click <strong className="text-navy-900">Accept delivery</strong>. Our team
                    then reviews the deal and pays the seller. Acceptance is final, so only accept when you&apos;re sure.
                  </p>
                  <p>
                    If something is wrong, open a dispute with your evidence. The funds stay locked until our team decides.{" "}
                    <Link href="/disputes" className="font-medium text-emerald-700 hover:underline">
                      How disputes work
                    </Link>
                    .
                  </p>
                </>
              ),
            },
            {
              id: "safe",
              title: "Safe-trading tips",
              body: (
                <ul className="list-disc space-y-2 pl-5 marker:text-emerald-600">
                  <li>Keep all communication in the transaction chat, so there&apos;s a record.</li>
                  <li>Never trust a screenshot of a payment or delivery — check your own dashboard.</li>
                  <li>Be wary of deals that look too good, or sellers who rush you.</li>
                  <li>
                    Read our{" "}
                    <Link href="/fraud-prevention" className="font-medium text-emerald-700 hover:underline">
                      fraud prevention guide
                    </Link>
                    .
                  </li>
                </ul>
              ),
            },
          ]}
        />
      </Section>
      <CtaBand title="Ready to buy safely?" />
    </>
  );
}
