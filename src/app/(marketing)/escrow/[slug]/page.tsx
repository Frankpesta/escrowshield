import { Suspense } from "react";
import { PageSkeleton } from "@/components/marketing/page-skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, ShieldCheck, ShieldX } from "lucide-react";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { FeeCalculator } from "@/components/marketing/fee-calculator";
import { HowItWorksStepper } from "@/components/marketing/how-it-works-stepper";
import { FadeUp } from "@/components/marketing/motion";
import { Breadcrumbs, Container, CtaBand, JsonLd, Section, SectionHeading } from "@/components/marketing/primitives";
import { USE_CASE_PAGES, findUseCase } from "@/content/usecases";
import { getUseCaseFaq } from "@/lib/content";

export function generateStaticParams() {
  return USE_CASE_PAGES.map((u) => ({ slug: u.slug }));
}

export async function generateMetadata({ params }: PageProps<"/escrow/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const u = findUseCase(slug);
  if (!u) return {};
  return {
    title: u.seoTitle,
    description: u.seoDescription,
    alternates: { canonical: `/escrow/${u.slug}` },
    openGraph: { title: u.seoTitle, description: u.seoDescription },
  };
}

/** Params are read inside Suspense so sibling navigations stay instant. */
export default function UseCasePage(props: PageProps<"/escrow/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UseCasePageContent params={props.params} />
    </Suspense>
  );
}

async function UseCasePageContent({ params }: { params: PageProps<"/escrow/[slug]">["params"] }) {
  const { slug } = await params;
  const u = findUseCase(slug);
  if (!u) notFound();
  const faq = await getUseCaseFaq(u.slug);
  const related = USE_CASE_PAGES.filter((r) => r.slug !== u.slug);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: "/" },
            { "@type": "ListItem", position: 2, name: u.name, item: `/escrow/${u.slug}` },
          ],
        }}
      />
      {/* Hero with calculator preset to this category */}
      <section className="bg-hero text-white">
        <Container className="grid items-center gap-12 py-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:py-20">
          <div>
            <Breadcrumbs tone="dark" items={[{ href: `/escrow/${u.slug}`, label: u.name }]} />
            <span className="inline-flex size-12 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-300">
              <u.icon className="size-6" />
            </span>
            <h1 className="mt-5 text-4xl font-bold text-balance sm:text-5xl">{u.h1}</h1>
            <p className="mt-5 max-w-xl text-lg text-navy-100">{u.sub}</p>
            <p className="mt-6 max-w-xl rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-navy-100">
              <strong className="text-white">{u.example.title}:</strong> {u.example.body}
            </p>
          </div>
          <FeeCalculator preset={{ category: u.category }} className="border-white/20 shadow-2xl shadow-navy-950/50" />
        </Container>
      </section>

      <Section>
        <SectionHeading eyebrow="How it works" title={`${u.name}, step by step.`} />
        <div className="mt-10">
          <HowItWorksStepper withTabs={false} initialSlug={u.slug} />
        </div>
      </Section>

      <Section tone="surface">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading eyebrow="Before you start" title="What to put in your terms." />
            <ul className="mt-8 space-y-3">
              {u.terms.map((t) => (
                <li key={t} className="flex gap-3 rounded-xl border bg-white p-4">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                  <span className="text-navy-900">{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <SectionHeading eyebrow="Delivery" title="Delivering and checking." />
            <div className="mt-8 space-y-4">
              {u.delivery.map((d) => (
                <div key={d.title} className="rounded-2xl border bg-white p-6">
                  <h3 className="font-heading font-semibold text-navy-900">{d.title}</h3>
                  <p className="mt-2 text-muted-foreground">{d.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Section>

      <Section>
        <SectionHeading eyebrow="Scams we stop" title="Common tricks, and how escrow blocks them." />
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {u.scams.map((s, i) => (
            <FadeUp key={s.scam} delay={i * 0.05} className="flex flex-col rounded-2xl border bg-white">
              <div className="flex gap-3 border-b p-5">
                <ShieldX className="mt-0.5 size-5 shrink-0 text-red-500" />
                <p className="font-medium text-navy-900">{s.scam}</p>
              </div>
              <div className="flex gap-3 p-5">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                <p className="text-muted-foreground">{s.protection}</p>
              </div>
            </FadeUp>
          ))}
        </div>
      </Section>

      {faq.length > 0 && (
        <Section tone="surface">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
            <SectionHeading eyebrow="FAQ" title={`${u.name}: your questions.`} />
            <FaqAccordion items={faq} />
          </div>
        </Section>
      )}

      <Section>
        <SectionHeading eyebrow="Related" title="Other ways to use EscrowShield." />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {related.map((r) => (
            <Link key={r.slug} href={`/escrow/${r.slug}`} className="group rounded-2xl border bg-white p-5 hover:shadow-md">
              <r.icon className="size-6 text-emerald-600" />
              <p className="mt-3 font-heading font-semibold text-navy-900">{r.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{r.tagline}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
                Learn more <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
