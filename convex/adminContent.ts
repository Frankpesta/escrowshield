import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { fail, requireAdmin } from "./lib/auth";
import { audit, requireReason } from "./lib/audit";

/**
 * Content CMS (spec §6, plan M7): FAQ, help centre categories and articles, and use-case FAQs.
 * Bodies are Markdown, rendered by a renderer that never injects HTML, so stored content
 * can't carry script. Raw HTML tags are refused anyway, to keep authors on the safe subset.
 */

export const USECASE_CATEGORIES = ["domains", "digital-goods", "online-businesses", "crypto-swaps"] as const;
const kindV = v.union(v.literal("faq"), v.literal("help_article"), v.literal("help_category"), v.literal("usecase_faq"));
type Kind = "faq" | "help_article" | "help_category" | "usecase_faq";

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LIMITS = { title: 140, body: 20_000, seoTitle: 70, seoDescription: 170 } as const;

function view(c: Doc<"contentItems">) {
  return {
    id: c._id,
    kind: c.kind as Kind,
    slug: c.slug,
    title: c.title,
    body: c.body,
    category: c.category ?? null,
    seoTitle: c.seoTitle ?? null,
    seoDescription: c.seoDescription ?? null,
    status: c.status,
    order: c.order,
    helpfulYes: c.helpfulYes,
    helpfulNo: c.helpfulNo,
    publishedAt: c.publishedAt ?? null,
    updatedAt: c.updatedAt,
  };
}

export const list = query({
  args: { kind: kindV },
  handler: async (ctx, { kind }) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("contentItems").withIndex("by_kind_slug", (q) => q.eq("kind", kind)).collect();
    const categories =
      kind === "help_article"
        ? (await ctx.db.query("contentItems").withIndex("by_kind_slug", (q) => q.eq("kind", "help_category")).collect()).map((c) => ({ slug: c.slug, title: c.title }))
        : kind === "usecase_faq"
          ? USECASE_CATEGORIES.map((slug) => ({ slug, title: slug.replace(/-/g, " ").replace(/^\w/, (x) => x.toUpperCase()) }))
          : [];
    return {
      items: rows.sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "") || a.order - b.order).map(view),
      categories,
    };
  },
});

export const get = query({
  args: { id: v.id("contentItems") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const c = await ctx.db.get(id);
    return c && c.kind !== "banner" ? view(c) : null;
  },
});

/** Create or update an item. New items start as drafts; edits to a published item go live at once. */
export const save = mutation({
  args: {
    id: v.optional(v.id("contentItems")),
    kind: kindV,
    slug: v.string(),
    title: v.string(),
    body: v.string(),
    category: v.optional(v.string()),
    seoTitle: v.optional(v.string()),
    seoDescription: v.optional(v.string()),
    order: v.number(),
  },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const slug = a.slug.trim().toLowerCase();
    const title = a.title.trim();
    const body = a.body.replace(/\r\n/g, "\n").trim();
    if (!SLUG_RE.test(slug) || slug.length > 80) fail("INVALID", "The slug must be lowercase words joined by dashes, e.g. how-payouts-work.");
    if (title.length < 3 || title.length > LIMITS.title) fail("INVALID", `The title must be 3–${LIMITS.title} characters.`);
    if (a.kind !== "help_category" && body.length < 10) fail("INVALID", "Write at least a sentence of content.");
    if (body.length > LIMITS.body) fail("INVALID", "The content is too long (20,000 characters at most).");
    if (/<\s*\/?\s*[a-z][^>]*>/i.test(body)) fail("INVALID", "HTML tags aren't allowed. Use Markdown: ## headings, - bullets, **bold**, [links](/path).");
    if (/\]\(\s*(javascript|data|vbscript):/i.test(body)) fail("INVALID", "Links must start with / or https://.");
    if (!Number.isInteger(a.order) || a.order < 0 || a.order > 9999) fail("INVALID", "Order must be a whole number from 0 to 9999.");
    const seoTitle = a.seoTitle?.trim() || undefined;
    const seoDescription = a.seoDescription?.trim() || undefined;
    if (seoTitle && seoTitle.length > LIMITS.seoTitle) fail("INVALID", `Keep the SEO title under ${LIMITS.seoTitle} characters.`);
    if (seoDescription && seoDescription.length > LIMITS.seoDescription) fail("INVALID", `Keep the SEO description under ${LIMITS.seoDescription} characters.`);

    let category: string | undefined;
    if (a.kind === "help_article") {
      category = a.category?.trim();
      const cat = category ? await ctx.db.query("contentItems").withIndex("by_kind_slug", (q) => q.eq("kind", "help_category").eq("slug", category!)).unique() : null;
      if (!cat) fail("INVALID", "Choose a help centre category.");
    } else if (a.kind === "usecase_faq") {
      category = a.category?.trim();
      if (!category || !(USECASE_CATEGORIES as readonly string[]).includes(category)) fail("INVALID", "Choose which use-case page this FAQ belongs to.");
    }

    const clash = await ctx.db.query("contentItems").withIndex("by_kind_slug", (q) => q.eq("kind", a.kind).eq("slug", slug)).collect();
    if (clash.some((c) => c._id !== a.id && (a.kind !== "help_article" && a.kind !== "usecase_faq" ? true : c.category === category))) {
      fail("TAKEN", "Another item already uses that slug.");
    }

    const now = Date.now();
    const fields = { slug, title, body, category, seoTitle, seoDescription, order: a.order, updatedBy: admin.user._id, updatedAt: now };
    if (a.id) {
      const cur = await ctx.db.get(a.id);
      if (!cur || cur.kind !== a.kind) fail("NOT_FOUND", "Item not found.");
      if (cur.kind === "help_category" && cur.slug !== slug) {
        const children = (await ctx.db.query("contentItems").withIndex("by_kind_slug", (q) => q.eq("kind", "help_article")).collect()).filter((x) => x.category === cur.slug);
        for (const c of children) await ctx.db.patch(c._id, { category: slug });
      }
      await ctx.db.patch(a.id, fields);
      await audit(ctx, admin, { action: "content.update", entityType: "content", entityId: a.id, before: { slug: cur.slug, title: cur.title }, after: { slug, title } });
      return a.id;
    }
    const id = await ctx.db.insert("contentItems", { kind: a.kind, ...fields, status: "draft", helpfulYes: 0, helpfulNo: 0 });
    await audit(ctx, admin, { action: "content.create", entityType: "content", entityId: id, after: { kind: a.kind, slug, title } });
    return id;
  },
});

export const setPublished = mutation({
  args: { id: v.id("contentItems"), published: v.boolean() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const c = await ctx.db.get(a.id);
    if (!c || c.kind === "banner") fail("NOT_FOUND", "Item not found.");
    const status = a.published ? "published" : "draft";
    if (c.status === status) return;
    if (a.published && c.kind === "help_article") {
      const cat = await ctx.db.query("contentItems").withIndex("by_kind_slug", (q) => q.eq("kind", "help_category").eq("slug", c.category ?? "")).unique();
      if (cat?.status !== "published") fail("INVALID_STATE", "Publish its category first.");
    }
    const now = Date.now();
    await ctx.db.patch(c._id, { status, publishedAt: a.published ? (c.publishedAt ?? now) : c.publishedAt, updatedAt: now, updatedBy: admin.user._id });
    await audit(ctx, admin, { action: a.published ? "content.publish" : "content.unpublish", entityType: "content", entityId: c._id, after: { slug: c.slug } });
  },
});

export const remove = mutation({
  args: { id: v.id("contentItems"), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireAdmin(ctx);
    const reason = requireReason(a.reason);
    const c = await ctx.db.get(a.id);
    if (!c || c.kind === "banner") fail("NOT_FOUND", "Item not found.");
    if (c.kind === "help_category") {
      const used = (await ctx.db.query("contentItems").withIndex("by_kind_slug", (q) => q.eq("kind", "help_article")).collect()).some((x) => x.category === c.slug);
      if (used) fail("INVALID_STATE", "Move or delete this category's articles first.");
    }
    await ctx.db.delete(c._id);
    await audit(ctx, admin, { action: "content.delete", entityType: "content", entityId: c._id, before: { kind: c.kind, slug: c.slug, title: c.title, body: c.body }, reason });
  },
});
