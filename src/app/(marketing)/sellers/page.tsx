import type { Metadata } from "next";
import Link from "next/link";
import { Guide } from "@/components/marketing/guide";
import { Callout, CtaBand, PageHero, Section } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "Guide for sellers",
  description:
    "How to sell digital products for crypto through EscrowShield: setting up a deal, waiting for secured payment, delivering with proof and getting paid.",
  alternates: { canonical: "/sellers" },
};

export default function SellersGuidePage() {
  return (
    <>
      <PageHero
        eyebrow="For sellers"
        title="Get paid by strangers, without chasing payments."
        intro="The buyer's crypto is secured before you hand anything over, and you're paid to a wallet locked in at the start. Here's how to sell smoothly."
        breadcrumbs={[{ href: "/sellers", label: "For sellers" }]}
      />
      <Section>
        <Guide
          aside={
            <Callout title="Only deliver after 'Payment secured'">
              Check your own dashboard. Never deliver based on a screenshot, an email or the buyer&apos;s word.
            </Callout>
          }
          sections={[
            {
              id: "setup",
              title: "Set up your account",
              body: (
                <p>
                  Create your account, verify your email and complete identity verification. Then save your payout wallets so
                  you can pick them when you accept a deal.
                </p>
              ),
              checklist: ["Identity verification approved", "Payout wallet saved for each coin you accept"],
            },
            {
              id: "create",
              title: "Create the transaction",
              body: (
                <>
                  <p>
                    You can create the deal yourself and invite the buyer by email, or accept an invite from the buyer. Describe
                    what you&apos;re selling as precisely as you can, and set a realistic delivery window.
                  </p>
                  <p>
                    When the buyer accepts your delivery, our team releases the payment to your EscrowShield balance. You
                    withdraw it to your own wallet whenever you like; every withdrawal is checked before it&apos;s sent.
                  </p>
                </>
              ),
              checklist: ["Clear description of what's included", "Delivery method and window you can meet", "A saved wallet to withdraw your balance to"],
            },
            {
              id: "wait",
              title: "Wait for the payment to be secured",
              body: (
                <p>
                  The buyer pays EscrowShield, and our team confirms the payment on the blockchain. You&apos;ll get a
                  notification and an email when the deal says <strong className="text-navy-900">Payment secured</strong>.
                  That&apos;s your signal to deliver.
                </p>
              ),
            },
            {
              id: "deliver",
              title: "Deliver with proof",
              body: (
                <>
                  <p>
                    Hand over the product the way you agreed, then mark the deal delivered and add proof: transfer confirmations,
                    files, keys, screenshots or a transaction hash for crypto swaps.
                  </p>
                  <p>Good proof is the fastest way to resolve any question from the buyer.</p>
                </>
              ),
            },
            {
              id: "paid",
              title: "Get paid",
              body: (
                <p>
                  Once the buyer accepts, our team reviews the deal and sends your payout to your locked wallet. You&apos;ll get
                  the transaction hash by email. Network fees for the payout are deducted from the amount sent.
                </p>
              ),
            },
            {
              id: "disputes",
              title: "If the buyer raises an issue",
              body: (
                <p>
                  Reply in the dispute with your evidence and respond to requests within 72 hours. Our team can release, refund
                  or split the payment based on what was delivered.{" "}
                  <Link href="/disputes" className="font-medium text-emerald-700 hover:underline">
                    How disputes work
                  </Link>
                  .
                </p>
              ),
            },
          ]}
        />
      </Section>
      <CtaBand title="Ready to sell safely?" />
    </>
  );
}
