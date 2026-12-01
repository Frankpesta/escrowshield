import { Suspense } from "react";
import { PageSkeleton } from "@/components/marketing/page-skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HelpfulVote } from "@/components/marketing/helpful-vote";
import { Markdown } from "@/components/marketing/markdown";
import { Breadcrumbs, Container, JsonLd } from "@/components/marketing/primitives";
import { getArticle, getArticlePaths } from "@/lib/content";

export async function generateStaticParams() {
  const paths = await getArticlePaths();
  return paths.map((p) => ({ category: p.category, slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/help/[category]/[slug]">): Promise<Metadata> {
  const { category, slug } = await params;
  const a = await getArticle(category, slug);
  if (!a) return {};
  return {
    title: a.seoTitle ?? a.title,
    description: a.seoDescription ?? undefined,
    alternates: { canonical: `/help/${category}/${slug}` },
    openGraph: { type: "article", title: a.title, description: a.seoDescription ?? undefined },
  };
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Params are read inside Suspense so sibling navigations stay instant. */
export default function HelpArticlePage(props: PageProps<"/help/[category]/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HelpArticlePageContent params={props.params} />
    </Suspense>
  );
}

async function HelpArticlePageContent({ params }: { params: PageProps<"/help/[category]/[slug]">["params"] }) {
  const { category, slug } = await params;
  const a = await getArticle(category, slug);
  if (!a) notFound();
  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: a.title,
            dateModified: new Date(a.updatedAt).toISOString(),
            description: a.seoDescription ?? undefined,
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Help centre", item: "/help" },
              { "@type": "ListItem", position: 2, name: a.categoryTitle, item: `/help/${category}` },
              { "@type": "ListItem", position: 3, name: a.title, item: `/help/${category}/${slug}` },
            ],
          },
        ]}
      />
      <Container className="grid gap-12 py-12 lg:grid-cols-[minmax(0,1fr)_280px] lg:py-16">
        <article className="max-w-3xl">
          <Breadcrumbs
            items={[
              { href: "/help", label: "Help centre" },
              { href: `/help/${category}`, label: a.categoryTitle },
              { href: `/help/${category}/${slug}`, label: a.title },
            ]}
          />
          <h1 className="text-3xl font-bold text-navy-900 sm:text-4xl">{a.title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">Updated {dateFmt.format(new Date(a.updatedAt))}</p>
          <Markdown source={a.body} className="mt-8 text-lg text-navy-800/90" />
          <div className="mt-12">
            <HelpfulVote id={a.id} />
          </div>
        </article>
        <aside className="space-y-6 lg:pt-14">
          {a.related.length > 0 && (
            <div className="rounded-2xl border p-5">
              <p className="font-heading font-semibold text-navy-900">Related articles</p>
              <ul className="mt-3 space-y-2 text-sm">
                {a.related.map((r) => (
                  <li key={r.slug}>
                    <Link href={`/help/${r.category}/${r.slug}`} className="text-navy-700 hover:text-emerald-700 hover:underline">
                      {r.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-2xl bg-navy-900 p-5 text-white">
            <p className="font-heading font-semibold">Still stuck?</p>
            <p className="mt-1 text-sm text-navy-100">Our team answers every message.</p>
            <Link href="/contact" className="mt-4 inline-block rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-emerald-400">
              Contact support
            </Link>
          </div>
        </aside>
      </Container>
    </>
  );
}
