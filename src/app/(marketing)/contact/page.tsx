import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Clock, ShieldAlert } from "lucide-react";
import { ContactForm } from "@/components/marketing/contact-form";
import { PageHero, Section } from "@/components/marketing/primitives";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Get in touch with the Es-crow team about a transaction, your account, or to report a scam.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Talk to a person."
        intro="Tell us what's going on and we'll reply by email. If it's about a deal, include the transaction ID so we can find it straight away."
        breadcrumbs={[{ href: "/contact", label: "Contact" }]}
      />
      <Section tone="surface">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
          <div className="rounded-3xl border bg-white p-6 sm:p-8">
            <ContactForm />
          </div>
          <aside className="space-y-4">
            <div className="rounded-2xl border bg-white p-5">
              <Clock className="size-5 text-emerald-600" />
              <p className="mt-3 font-heading font-semibold text-navy-900">Response time</p>
              <p className="mt-1 text-sm text-muted-foreground">We reply by email as soon as we can. Include your transaction reference so we can find it quickly.</p>
            </div>
            <div className="rounded-2xl border bg-white p-5">
              <BookOpen className="size-5 text-emerald-600" />
              <p className="mt-3 font-heading font-semibold text-navy-900">Quick answers</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Many questions are answered in the{" "}
                <Link href="/help" className="font-medium text-emerald-700 hover:underline">
                  help centre
                </Link>{" "}
                and{" "}
                <Link href="/faq" className="font-medium text-emerald-700 hover:underline">
                  FAQ
                </Link>
                .
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
              <ShieldAlert className="size-5 text-amber-600" />
              <p className="mt-3 font-heading font-semibold text-amber-950">We&apos;ll never ask for your password</p>
              <p className="mt-1 text-sm text-amber-900">
                Or ask you to send crypto anywhere except your transaction&apos;s payment page.
              </p>
            </div>
          </aside>
        </div>
      </Section>
    </>
  );
}
