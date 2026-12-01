import { Suspense } from "react";
import { PageSkeleton } from "@/components/marketing/page-skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { Markdown } from "@/components/marketing/markdown";
import { Breadcrumbs, Container } from "@/components/marketing/primitives";
import { LEGAL_PAGES, legalBySlug } from "@/content/legal";

export function generateStaticParams() {
  return LEGAL_PAGES.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = legalBySlug(slug);
  if (!p) return {};
  return { title: p.title, description: p.description, alternates: { canonical: `/legal/${p.slug}` } };
}

/** Params are read inside Suspense so sibling navigations stay instant. */
export default function LegalPage(props: PageProps<"/legal/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LegalPageContent params={props.params} />
    </Suspense>
  );
}

async function LegalPageContent({ params }: { params: PageProps<"/legal/[slug]">["params"] }) {
  const { slug } = await params;
  const page = legalBySlug(slug);
  if (!page) notFound();
  return (
    <Container className="grid gap-12 py-12 lg:grid-cols-[220px_minmax(0,1fr)] lg:py-16">
      <nav aria-label="Legal" className="order-2 lg:order-1">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Legal</p>
        <ul className="mt-3 space-y-1 text-sm">
          {LEGAL_PAGES.map((p) => (
            <li key={p.slug}>
              <Link
                href={`/legal/${p.slug}`}
                aria-current={p.slug === page.slug ? "page" : undefined}
                className={
                  p.slug === page.slug
                    ? "block rounded-lg bg-emerald-50 px-3 py-2 font-medium text-emerald-800"
                    : "block rounded-lg px-3 py-2 text-muted-foreground hover:bg-surface hover:text-navy-900"
                }
              >
                {p.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <article className="order-1 max-w-3xl lg:order-2">
        <Breadcrumbs items={[{ href: `/legal/${page.slug}`, label: page.title }]} />
        <h1 className="text-3xl font-bold text-navy-900 sm:text-4xl">{page.title}</h1>
        <div role="note" className="mt-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>
            Draft for review. Final wording is being prepared with legal counsel in [JURISDICTION] and will replace this page
            before launch.
          </p>
        </div>
        <Markdown source={page.body} className="mt-8 text-navy-800/90" />
      </article>
    </Container>
  );
}
