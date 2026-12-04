import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Camera, Globe, Link2Off, Network, Flag } from "lucide-react";
import { FadeUp } from "@/components/marketing/motion";
import { CtaBand, PageHero, Section } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "Fraud prevention and safe trading",
  description:
    "How to spot crypto escrow scams: fake escrow sites, requests to pay outside the platform, fake payment screenshots and wrong-network tricks.",
  alternates: { canonical: "/fraud-prevention" },
};

const SCAMS = [
  {
    icon: Globe,
    title: "Fake escrow sites",
    body: "Scammers build sites that look like a real escrow service and send you the link. You pay, and the 'escrow' disappears.",
    tips: ["Type our address yourself or use a bookmark.", "Check the domain carefully before signing in.", "We never send payment addresses by email or chat."],
  },
  {
    icon: Link2Off,
    title: "Pay me outside the platform",
    body: "A seller offers a discount if you pay them directly, or says escrow is 'having problems'. Once you pay, you have no protection.",
    tips: ["Only pay on your transaction's payment page.", "Report anyone who asks you to pay elsewhere."],
  },
  {
    icon: Camera,
    title: "Fake 'payment secured' screenshots",
    body: "A buyer sends a screenshot or a fake email saying the payment is secured, hoping you'll deliver before checking.",
    tips: ["Sellers: check your own dashboard, every time.", "Look for your anti-phishing code in every email from us."],
  },
  {
    icon: Network,
    title: "Wrong-network tricks",
    body: "Someone insists you send on a different network 'because it's cheaper'. Coins on the wrong network may never arrive.",
    tips: ["Send only the coin and network shown on the payment page.", "Withdraw only to a wallet on the same network as your balance."],
  },
];

export default function FraudPreventionPage() {
  return (
    <>
      <PageHero
        eyebrow="Fraud prevention"
        title="Spot the scam before it costs you."
        intro="Escrow protects you only when you stay inside it. These are the tricks scammers use most, and how to avoid them."
        breadcrumbs={[{ href: "/fraud-prevention", label: "Fraud prevention" }]}
      />
      <Section>
        <div className="grid gap-5 md:grid-cols-2">
          {SCAMS.map((s, i) => (
            <FadeUp key={s.title} delay={i * 0.04} className="rounded-2xl border bg-white p-6">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-xl bg-red-50 text-red-600">
                  <s.icon className="size-5" />
                </span>
                <h2 className="font-heading text-xl font-semibold text-navy-900">{s.title}</h2>
              </div>
              <p className="mt-4 text-muted-foreground">{s.body}</p>
              <ul className="mt-4 space-y-2">
                {s.tips.map((t) => (
                  <li key={t} className="flex gap-2 text-sm text-navy-900">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-emerald-600" /> {t}
                  </li>
                ))}
              </ul>
            </FadeUp>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-start gap-5 rounded-3xl bg-navy-900 p-8 text-white sm:flex-row sm:items-center">
          <Flag className="size-10 shrink-0 text-emerald-400" />
          <div className="flex-1">
            <h2 className="text-2xl font-bold">How to report a user or a fake site</h2>
            <p className="mt-2 text-navy-100">
              Inside a transaction, use the help card to report the other party. For fake sites or messages pretending to be us,
              send us the link or screenshot.
            </p>
          </div>
          <Link href="/contact" className="shrink-0 rounded-xl bg-emerald-500 px-5 py-3 font-semibold text-navy-950 hover:bg-emerald-400">
            Report it
          </Link>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
