import type { Metadata } from "next";
import { Code2, Headphones, Layers, Repeat } from "lucide-react";
import { ContactForm } from "@/components/marketing/contact-form";
import { FadeUp } from "@/components/marketing/motion";
import { CtaBand, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "Es-crow for business",
  description:
    "Escrow for repeat sellers, agencies and marketplaces selling digital products for crypto. Bulk deal tips, dedicated support and an API on the way.",
  alternates: { canonical: "/business" },
};

const FEATURES = [
  { icon: Repeat, title: "Built for repeat deals", body: "Save payout wallets once, reuse them on every deal, and track everything from one dashboard with CSV exports." },
  { icon: Layers, title: "No account limits", body: "Once you're verified, there are no per-account caps on deal size or volume. Talk to us about very large deals." },
  { icon: Headphones, title: "A direct line to our team", body: "Business accounts get a dedicated support contact for questions about deals, payouts and disputes." },
  { icon: Code2, title: "API coming soon", body: "Create and track transactions from your own platform. Join the waitlist below to hear first." },
];

const TIPS = [
  "Use a consistent description template so buyers know exactly what they'll receive.",
  "Set delivery windows you can always meet, even on busy days.",
  "Keep proof of every delivery: it makes disputes quick and rare.",
  "Ask buyers to keep all messages in the transaction chat.",
];

export default function BusinessPage() {
  return (
    <>
      <PageHero
        eyebrow="For business"
        title="Escrow for teams that sell online every day."
        intro="Agencies, resellers and marketplaces use escrow to close deals with new customers faster — without either side going first."
        breadcrumbs={[{ href: "/business", label: "Business" }]}
      />
      <Section>
        <div className="grid gap-5 md:grid-cols-2">
          {FEATURES.map((f, i) => (
            <FadeUp key={f.title} delay={i * 0.04} className="rounded-2xl border bg-white p-6">
              <f.icon className="size-6 text-emerald-600" />
              <h2 className="mt-4 font-heading text-xl font-semibold text-navy-900">{f.title}</h2>
              <p className="mt-2 text-muted-foreground">{f.body}</p>
            </FadeUp>
          ))}
        </div>
      </Section>
      <Section tone="surface">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading eyebrow="Bulk deal tips" title="Run many deals smoothly." />
            <ul className="mt-8 space-y-3">
              {TIPS.map((t) => (
                <li key={t} className="rounded-xl border bg-white p-4 text-navy-900">
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl border bg-white p-6 sm:p-8">
            <h2 className="font-heading text-2xl font-bold text-navy-900">Talk to us</h2>
            <p className="mt-2 text-muted-foreground">
              Tell us about your business and volumes, or join the API waitlist. We&apos;ll get back to you by email.
            </p>
            <div className="mt-6">
              <ContactForm
                defaultTopic="Business enquiry"
                compact
                submitLabel="Send enquiry"
                messagePlaceholder="What do you sell, roughly how many deals a month, and are you interested in the API?"
              />
            </div>
          </div>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
