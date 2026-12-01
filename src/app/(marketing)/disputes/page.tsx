import type { Metadata } from "next";
import { Clock, FileSearch, Gavel, MessageSquare, Scale, ShieldCheck } from "lucide-react";
import { FadeUp } from "@/components/marketing/motion";
import { Callout, CtaBand, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "How disputes work",
  description:
    "When you can open a dispute on EscrowShield, what evidence helps, how long it takes, and how our team decides to release, refund or split the payment.",
  alternates: { canonical: "/disputes" },
};

const STEPS = [
  { icon: MessageSquare, title: "Open the dispute", body: "From the transaction page, choose a reason and describe what went wrong. The funds are frozen immediately." },
  { icon: FileSearch, title: "Both sides add evidence", body: "Upload screenshots, files and transaction hashes. Our team may ask either side for more information." },
  { icon: Clock, title: "Respond within 72 hours", body: "Each side has 72 hours to reply to a request. If someone doesn't respond, we decide on the evidence we have." },
  { icon: Gavel, title: "Our team decides", body: "We release the payment to the seller, refund the buyer, or split it, and explain the reason to both sides." },
];

const LOOK_AT = [
  "The agreed terms and every version of them",
  "The delivery proof the seller added",
  "Messages in the transaction chat",
  "On-chain records: payment, and coins sent in a swap",
  "Evidence both sides upload during the dispute",
];

export default function DisputesPage() {
  return (
    <>
      <PageHero
        eyebrow="Disputes"
        title="When a deal goes wrong, a person decides."
        intro="If the delivery isn't what was agreed, either side can open a dispute. The money stays locked until our team has looked at both sides."
        breadcrumbs={[{ href: "/disputes", label: "How disputes work" }]}
      />
      <Section>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <SectionHeading eyebrow="When" title="When you can open a dispute." />
            <p className="mt-4 text-muted-foreground">
              Any time after the payment is secured and before the deal is completed. Once a buyer accepts and the payout is
              sent, the deal is final.
            </p>
            <div className="mt-6">
              <Callout title="Common reasons">
                Not delivered · not as described · access revoked after delivery · something else agreed in the terms.
              </Callout>
            </div>
          </div>
          <ol className="grid gap-4 sm:grid-cols-2">
            {STEPS.map((s, i) => (
              <FadeUp key={s.title} delay={i * 0.05} className="rounded-2xl border bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <s.icon className="size-5" />
                  </span>
                  <span className="font-mono text-sm text-muted-foreground">Step {i + 1}</span>
                </div>
                <h3 className="mt-4 font-heading text-lg font-semibold text-navy-900">{s.title}</h3>
                <p className="mt-1 text-muted-foreground">{s.body}</p>
              </FadeUp>
            ))}
          </ol>
        </div>
      </Section>
      <Section tone="surface">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading eyebrow="Evidence" title="What our team looks at." />
            <ul className="mt-8 space-y-3">
              {LOOK_AT.map((l) => (
                <li key={l} className="flex gap-3 rounded-xl border bg-white p-4 text-navy-900">
                  <FileSearch className="mt-0.5 size-5 shrink-0 text-emerald-600" /> {l}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <SectionHeading eyebrow="Outcomes" title="Three possible decisions." />
            <div className="mt-8 space-y-4">
              {[
                { icon: ShieldCheck, t: "Release", b: "The seller delivered what was agreed. The payment is released to the seller." },
                { icon: Scale, t: "Split", b: "Part of the deal was delivered. The payment is divided between buyer and seller in the amounts we decide." },
                { icon: ShieldCheck, t: "Refund", b: "The seller didn't deliver what was agreed. The buyer is refunded to their locked refund address." },
              ].map((o) => (
                <div key={o.t} className="flex gap-4 rounded-2xl border bg-white p-5">
                  <o.icon className="mt-0.5 size-6 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-heading font-semibold text-navy-900">{o.t}</p>
                    <p className="mt-1 text-muted-foreground">{o.b}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-6 text-sm text-muted-foreground">
              Our decision is final within the platform. Network fees for sending payouts and refunds are deducted from the
              amounts sent. See the escrow instructions for full details.
            </p>
          </div>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
