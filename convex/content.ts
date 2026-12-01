import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

const pub = (c: {
  _id: string;
  slug: string;
  title: string;
  body: string;
  category?: string;
  seoTitle?: string;
  seoDescription?: string;
  updatedAt: number;
  order: number;
}) => ({
  id: c._id,
  slug: c.slug,
  title: c.title,
  body: c.body,
  category: c.category ?? null,
  seoTitle: c.seoTitle ?? null,
  seoDescription: c.seoDescription ?? null,
  updatedAt: c.updatedAt,
  order: c.order,
});

/** Published FAQ items (kind "faq"), or a use-case page's FAQ when `category` is given. */
export const listFaq = query({
  args: { category: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, { category, limit }) => {
    const kind = category ? "usecase_faq" : "faq";
    let rows = await ctx.db
      .query("contentItems")
      .withIndex("by_kind_status", (q) => q.eq("kind", kind).eq("status", "published"))
      .collect();
    if (category) rows = rows.filter((r) => r.category === category);
    return rows.slice(0, limit ?? 100).map(pub);
  },
});

export const helpCategories = query({
  args: {},
  handler: async (ctx) => {
    const cats = await ctx.db
      .query("contentItems")
      .withIndex("by_kind_status", (q) => q.eq("kind", "help_category").eq("status", "published"))
      .collect();
    const articles = await ctx.db
      .query("contentItems")
      .withIndex("by_kind_status", (q) => q.eq("kind", "help_article").eq("status", "published"))
      .collect();
    return cats.map((c) => ({
      ...pub(c),
      articles: articles
        .filter((a) => a.category === c.slug)
        .sort((a, b) => a.order - b.order)
        .map((a) => ({ slug: a.slug, title: a.title })),
    }));
  },
});

export const getHelpCategory = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const cat = await ctx.db
      .query("contentItems")
      .withIndex("by_kind_slug", (q) => q.eq("kind", "help_category").eq("slug", slug))
      .unique();
    if (!cat || cat.status !== "published") return null;
    const articles = (
      await ctx.db
        .query("contentItems")
        .withIndex("by_kind_status", (q) => q.eq("kind", "help_article").eq("status", "published"))
        .collect()
    )
      .filter((a) => a.category === slug)
      .sort((a, b) => a.order - b.order);
    return { ...pub(cat), articles: articles.map(pub) };
  },
});

export const getArticle = query({
  args: { category: v.string(), slug: v.string() },
  handler: async (ctx, { category, slug }) => {
    const a = await ctx.db
      .query("contentItems")
      .withIndex("by_kind_slug", (q) => q.eq("kind", "help_article").eq("slug", slug))
      .unique();
    if (!a || a.status !== "published" || a.category !== category) return null;
    const related = (
      await ctx.db
        .query("contentItems")
        .withIndex("by_kind_status", (q) => q.eq("kind", "help_article").eq("status", "published"))
        .collect()
    )
      .filter((r) => r.category === category && r._id !== a._id)
      .slice(0, 4)
      .map((r) => ({ slug: r.slug, title: r.title, category: r.category! }));
    const cat = await ctx.db
      .query("contentItems")
      .withIndex("by_kind_slug", (q) => q.eq("kind", "help_category").eq("slug", category))
      .unique();
    return { ...pub(a), categoryTitle: cat?.title ?? category, related };
  },
});

/** All published article paths (for generateStaticParams and the sitemap). */
export const articlePaths = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("contentItems")
      .withIndex("by_kind_status", (q) => q.eq("kind", "help_article").eq("status", "published"))
      .collect();
    return rows.map((r) => ({ category: r.category ?? "", slug: r.slug, updatedAt: r.updatedAt }));
  },
});

/** Full-text search across published help articles and FAQ. */
export const searchHelp = query({
  args: { q: v.string() },
  handler: async (ctx, { q }) => {
    const term = q.trim().slice(0, 100);
    if (term.length < 2) return [];
    const seen = new Set<string>();
    const out: { kind: "help_article" | "faq"; slug: string; title: string; category: string | null; snippet: string }[] = [];
    for (const kind of ["help_article", "faq"] as const) {
      for (const index of ["search_title", "search_body"] as const) {
        const hits = await ctx.db
          .query("contentItems")
          .withSearchIndex(index, (s) =>
            (index === "search_title" ? s.search("title", term) : s.search("body", term))
              .eq("kind", kind)
              .eq("status", "published"),
          )
          .take(8);
        for (const h of hits) {
          if (seen.has(h._id)) continue;
          seen.add(h._id);
          out.push({
            kind,
            slug: h.slug,
            title: h.title,
            category: h.category ?? null,
            snippet: h.body.replace(/[#*_`>-]/g, "").slice(0, 160),
          });
        }
      }
    }
    return out.slice(0, 12);
  },
});

/** Site-wide announcement banner set by admins. */
export const banner = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("contentItems")
      .withIndex("by_kind_status", (q) => q.eq("kind", "banner").eq("status", "published"))
      .first();
    return row ? { text: row.body, title: row.title } : null;
  },
});

/** "Was this helpful?" vote. One vote per browser is enforced client-side; counts are coarse. */
export const voteHelpful = mutation({
  args: { id: v.id("contentItems"), helpful: v.boolean() },
  handler: async (ctx, { id, helpful }) => {
    const item = await ctx.db.get(id);
    if (!item || item.kind !== "help_article" || item.status !== "published") return;
    await ctx.db.patch(id, helpful ? { helpfulYes: item.helpfulYes + 1 } : { helpfulNo: item.helpfulNo + 1 });
  },
});
