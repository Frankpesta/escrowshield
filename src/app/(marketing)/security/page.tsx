import Link from "next/link";
import type { Metadata } from "next";
import { Eye, KeyRound, Lock, Mail, ScanSearch, ShieldAlert, UserCheck, Users } from "lucide-react";
import { FadeUp } from "@/components/marketing/motion";
import { Callout, CtaBand, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "Security and custody",
  description:
    "How Es-crow protects money in escrow: people approve every payout and withdrawal, every trader is verified, and every payment is reviewed.",
  alternates: { canonical: "/security" },
};

const PILLARS = [
  {
    icon: Users,
    title: "People in the loop",
    body: "No payout or refund happens automatically. Every one is checked against the payment, the delivery record and the chat before it's approved and sent by a member of our team.",
  },
  {
    icon: Lock,
    title: "Reviewed withdrawals",
    body: "Completed deals and refunds go to your Es-crow balance. Every withdrawal to your own wallet is checked by our team before it's sent, and you're emailed whenever a wallet is added to your account.",
  },
  {
    icon: UserCheck,
    title: "Verified traders",
    body: "Every user passes an identity check reviewed by our team before they can create, pay for or be paid for a transaction.",
  },
  {
    icon: ScanSearch,
    title: "Reviewed payments",
    body: "Every incoming payment is checked by our team before a deal is marked secured. Payments linked to theft, sanctions or illicit markets are held for review.",
  },
  {
    icon: Eye,
    title: "A full record",
    body: "Every status change, message, payment confirmation and payout is logged with a timestamp. Every action our team takes is recorded in an audit log that can't be edited.",
  },
  {
    icon: KeyRound,
    title: "Account protection",
    body: "Strong-password rules with a breached-password check, sign-in limits that lock out repeated guessing, and an anti-phishing code in every email we send.",
  },
];

export default function SecurityPage() {
  return (
    <>
      <PageHero
        eyebrow="Security"
        title="How we protect the money in escrow."
        intro="Automation keeps the record. People decide when money moves. Here is exactly how Es-crow keeps funds safe — and what we don't claim."
        breadcrumbs={[{ href: "/security", label: "Security" }]}
      />

      <Section>
        <SectionHeading eyebrow="Custody" title="Where the money sits." />
        <div className="mt-6 max-w-3xl space-y-4 text-lg text-muted-foreground">
          <p>
            When a buyer pays, the crypto goes to an Es-crow company wallet for that coin and network. It stays there
            until the deal completes. Every transaction keeps its own balance in our records, so we always know exactly whose
            funds are whose.
          </p>
          <p>
            Releases and refunds are decided by our team and credited to the user&apos;s Es-crow balance. Withdrawals are
            reviewed and sent manually by our team, only to a wallet the user has saved to their account.
          </p>
        </div>
      </Section>

      <Section tone="surface">
        <SectionHeading eyebrow="Controls" title="Six layers of protection." />
        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map((p, i) => (
            <FadeUp key={p.title} delay={i * 0.04} className="rounded-2xl border bg-white p-6">
              <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <p.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-heading text-lg font-semibold text-navy-900">{p.title}</h3>
              <p className="mt-2 text-muted-foreground">{p.body}</p>
            </FadeUp>
          ))}
        </div>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <SectionHeading eyebrow="Your part" title="How to stay safe." />
            <ul className="mt-6 space-y-3 text-muted-foreground">
              <li className="flex gap-3"><ShieldAlert className="mt-0.5 size-5 shrink-0 text-emerald-600" /> Only pay to the address shown on your transaction page — never one sent by email or chat.</li>
              <li className="flex gap-3"><ShieldAlert className="mt-0.5 size-5 shrink-0 text-emerald-600" /> Sellers: only deliver once your own dashboard says Payment secured.</li>
              <li className="flex gap-3"><Mail className="mt-0.5 size-5 shrink-0 text-emerald-600" /> Set an anti-phishing code and check it in every email from us.</li>
              <li className="flex gap-3"><KeyRound className="mt-0.5 size-5 shrink-0 text-emerald-600" /> Use a unique password that you don&apos;t use anywhere else.</li>
            </ul>
          </div>
          <div id="disclosure" className="space-y-4">
            <SectionHeading eyebrow="Responsible disclosure" title="Found a security issue?" />
            <p className="text-muted-foreground">
              We welcome reports from security researchers. Send the details and steps to reproduce through our{" "}
              <Link href="/contact" className="font-medium text-emerald-700 hover:underline">
                contact page
              </Link>{" "}
              and choose &ldquo;Security issue&rdquo;. Please give us reasonable time to fix the issue before sharing it, and
              don&apos;t access other users&apos; data or disrupt the service while testing.
            </p>
            <Callout title="Report a fake Es-crow site">
              If you see a site or message pretending to be Es-crow, report it through our contact page so we can warn
              others and get it taken down.
            </Callout>
          </div>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
