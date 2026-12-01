import type { MetadataRoute } from "next";
import { USE_CASE_PAGES } from "@/content/usecases";
import { LEGAL_PAGES } from "@/content/legal";
import { getArticlePaths, getHelpCategories } from "@/lib/content";

const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

const STATIC = [
  ["/", 1],
  ["/how-it-works", 0.9],
  ["/fees", 0.9],
  ["/security", 0.8],
  ["/supported-crypto", 0.8],
  ["/why-crypto-escrow", 0.7],
  ["/buyers", 0.7],
  ["/sellers", 0.7],
  ["/business", 0.6],
  ["/help", 0.7],
  ["/faq", 0.7],
  ["/disputes", 0.6],
  ["/fraud-prevention", 0.6],
  ["/about", 0.5],
  ["/contact", 0.5],
  ["/signup", 0.5],
] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [articles, categories] = await Promise.all([getArticlePaths(), getHelpCategories()]);
  return [
    ...STATIC.map(([path, priority]) => ({ url: `${base}${path}`, priority, changeFrequency: "weekly" as const })),
    ...USE_CASE_PAGES.map((u) => ({ url: `${base}/escrow/${u.slug}`, priority: 0.9, changeFrequency: "weekly" as const })),
    ...categories.map((c) => ({ url: `${base}/help/${c.slug}`, priority: 0.5 })),
    ...articles.map((a) => ({ url: `${base}/help/${a.category}/${a.slug}`, lastModified: new Date(a.updatedAt), priority: 0.5 })),
    ...LEGAL_PAGES.map((p) => ({ url: `${base}/legal/${p.slug}`, priority: 0.3 })),
  ];
}
