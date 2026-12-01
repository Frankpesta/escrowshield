import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CreditCard, KeyRound, Package, Percent, Rocket, Scale, Wallet, Banknote } from "lucide-react";
import { HelpSearch } from "@/components/marketing/help-search";
import { Breadcrumbs, Container, Section } from "@/components/marketing/primitives";
import { getHelpCategories } from "@/lib/content";

export const metadata: Metadata = {
  title: "Help centre",
  description: "Answers about paying, delivering, disputes, payouts, wallets, identity verification and fees on EscrowShield.",
  alternates: { canonical: "/help" },
};

const ICONS: Record<string, typeof Rocket> = {
  "getting-started": Rocket,
  "identity-verification": BadgeCheck,
  paying: CreditCard,
  delivering: Package,
  "accepting-and-disputes": Scale,
  "payouts-and-refunds": Banknote,
  "wallets-and-networks": Wallet,
  "account-and-security": KeyRound,
  fees: Percent,
};

export default async function HelpPage() {
  const categories = await getHelpCategories();
  return (
    <>
      <section className="bg-hero text-white">
        <Container className="py-16 text-center lg:py-24">
          <div className="flex justify-center">
            <Breadcrumbs tone="dark" items={[{ href: "/help", label: "Help centre" }]} />
          </div>
          <h1 className="text-4xl font-bold sm:text-5xl">How can we help?</h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-navy-100">Search our guides, or browse by topic below.</p>
          <div className="mt-8">
            <HelpSearch />
          </div>
        </Container>
      </section>
      <Section tone="surface">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => {
            const Icon = ICONS[c.slug] ?? Rocket;
            return (
              <div key={c.slug} className="flex flex-col rounded-2xl border bg-white p-6">
                <Link href={`/help/${c.slug}`} className="group">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <Icon className="size-5" />
                  </span>
                  <h2 className="mt-4 font-heading text-lg font-semibold text-navy-900 group-hover:underline">{c.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{c.body}</p>
                </Link>
                <ul className="mt-4 flex-1 space-y-2 border-t pt-4 text-sm">
                  {c.articles.slice(0, 4).map((a) => (
                    <li key={a.slug}>
                      <Link href={`/help/${c.slug}/${a.slug}`} className="text-navy-700 hover:text-emerald-700 hover:underline">
                        {a.title}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link href={`/help/${c.slug}`} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
                  All articles <ArrowRight className="size-4" />
                </Link>
              </div>
            );
          })}
        </div>
        <div className="mt-12 flex flex-col items-start gap-4 rounded-2xl border bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-heading text-lg font-semibold text-navy-900">Still need help?</p>
            <p className="text-muted-foreground">Our team answers every message by email.</p>
          </div>
          <div className="flex gap-3">
            <Link href="/faq" className="rounded-xl border px-4 py-2.5 font-semibold text-navy-900 hover:bg-surface">
              Read the FAQ
            </Link>
            <Link href="/contact" className="rounded-xl bg-navy-900 px-4 py-2.5 font-semibold text-white hover:bg-navy-800">
              Contact support
            </Link>
          </div>
        </div>
      </Section>
    </>
  );
}
