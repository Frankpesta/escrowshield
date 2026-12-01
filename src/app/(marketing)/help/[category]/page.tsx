import { Suspense } from "react";
import { PageSkeleton } from "@/components/marketing/page-skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { PageHero, Section } from "@/components/marketing/primitives";
import { getHelpCategories, getHelpCategory } from "@/lib/content";

export async function generateStaticParams() {
  const cats = await getHelpCategories();
  return cats.map((c) => ({ category: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/help/[category]">): Promise<Metadata> {
  const { category } = await params;
  const cat = await getHelpCategory(category);
  if (!cat) return {};
  return {
    title: `${cat.title} — Help centre`,
    description: cat.body,
    alternates: { canonical: `/help/${cat.slug}` },
  };
}

/** Params are read inside Suspense so sibling navigations stay instant. */
export default function HelpCategoryPage(props: PageProps<"/help/[category]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HelpCategoryPageContent params={props.params} />
    </Suspense>
  );
}

async function HelpCategoryPageContent({ params }: { params: PageProps<"/help/[category]">["params"] }) {
  const { category } = await params;
  const cat = await getHelpCategory(category);
  if (!cat) notFound();
  return (
    <>
      <PageHero
        title={cat.title}
        intro={cat.body}
        breadcrumbs={[
          { href: "/help", label: "Help centre" },
          { href: `/help/${cat.slug}`, label: cat.title },
        ]}
      />
      <Section tone="surface">
        <ul className="mx-auto max-w-3xl divide-y rounded-2xl border bg-white">
          {cat.articles.map((a) => (
            <li key={a.slug}>
              <Link href={`/help/${cat.slug}/${a.slug}`} className="flex items-center gap-4 p-5 hover:bg-surface">
                <span className="flex-1">
                  <span className="block font-heading font-semibold text-navy-900">{a.title}</span>
                  {a.seoDescription && <span className="mt-1 block text-sm text-muted-foreground">{a.seoDescription}</span>}
                </span>
                <ChevronRight className="size-5 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
