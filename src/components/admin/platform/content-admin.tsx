"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useMutation } from "convex/react";
import { ArrowLeft, ChevronRight, Eye, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Markdown } from "@/components/marketing/markdown";
import { FormError } from "@/components/auth/form-bits";
import { Card, Empty, FormDialog, Loading, PageHeader, Tag } from "@/components/admin/money/shared";
import { errorMessage } from "@/lib/convex-error";
import { fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";

type Kind = "faq" | "help_category" | "help_article" | "usecase_faq";
const KINDS: { kind: Kind; label: string; one: string }[] = [
  { kind: "faq", label: "FAQ", one: "FAQ" },
  { kind: "help_article", label: "Help articles", one: "help article" },
  { kind: "help_category", label: "Help categories", one: "help category" },
  { kind: "usecase_faq", label: "Use-case FAQs", one: "use-case FAQ" },
];
const isKind = (k: string | null): k is Kind => KINDS.some((x) => x.kind === k);
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

/** Public URL of a published item, for the "view" link. */
function publicUrl(kind: Kind, slug: string, category: string | null) {
  if (kind === "faq") return "/faq";
  if (kind === "help_category") return `/help/${slug}`;
  if (kind === "help_article") return `/help/${category}/${slug}`;
  return null;
}

export function ContentAdmin() {
  const p = useSearchParams();
  const id = p.get("id") as Id<"contentItems"> | null;
  const kind: Kind = isKind(p.get("kind")) ? (p.get("kind") as Kind) : "faq";
  if (id) return <EditExisting id={id} />;
  if (p.get("new") !== null) return <Editor kind={kind} />;
  return <ContentList kind={kind} />;
}

function ContentList({ kind }: { kind: Kind }) {
  const router = useRouter();
  const pathname = usePathname();
  const data = useAuthedQuery(api.adminContent.list, { kind });
  const publish = useMutation(api.adminContent.setPublished);
  const meta = KINDS.find((k) => k.kind === kind)!;
  const catTitle = (slug: string | null) => data?.categories.find((c) => c.slug === slug)?.title ?? slug;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Content"
        description="Pages and answers on the public site. Written in Markdown; published changes appear on the site within a few minutes."
        actions={
          <Button asChild className="bg-emerald-600 text-white hover:bg-emerald-700">
            <Link href={`${pathname}?kind=${kind}&new`}>
              <Plus className="size-4" /> New {meta.one}
            </Link>
          </Button>
        }
      />
      <div role="tablist" aria-label="Content type" className="scrollbar-none flex gap-1 overflow-x-auto border-b">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            role="tab"
            aria-selected={k.kind === kind}
            onClick={() => router.replace(`${pathname}?kind=${k.kind}`)}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium",
              k.kind === kind ? "border-emerald-600 text-navy-900" : "border-transparent text-muted-foreground hover:text-navy-900",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>
      <Card className="overflow-hidden [&>div]:p-0">
        {!data ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : data.items.length === 0 ? (
          <Empty>Nothing here yet.</Empty>
        ) : (
          <ul className="divide-y">
            {data.items.map((c) => (
              <li key={c.id} className="relative flex items-center gap-4 px-5 py-3.5 hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <Link href={`${pathname}?id=${c.id}`} className="font-medium text-navy-900 after:absolute after:inset-0">
                    {c.title}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">
                    {c.category ? `${catTitle(c.category)} · ` : ""}/{c.slug} · order {c.order} · updated {fmtDateTime(c.updatedAt)}
                    {kind === "help_article" && c.helpfulYes + c.helpfulNo > 0 && ` · ${Math.round((100 * c.helpfulYes) / (c.helpfulYes + c.helpfulNo))}% found it helpful`}
                  </p>
                </div>
                <label className="relative z-10 flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  {c.status === "published" ? "Published" : "Draft"}
                  <Switch
                    checked={c.status === "published"}
                    label={c.status === "published" ? `Unpublish ${c.title}` : `Publish ${c.title}`}
                    onCheckedChange={(v) => void publish({ id: c.id, published: v }).catch((e) => toast.error(errorMessage(e)))}
                  />
                </label>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function EditExisting({ id }: { id: Id<"contentItems"> }) {
  const item = useAuthedQuery(api.adminContent.get, { id });
  if (item === undefined) return <Loading rows={6} />;
  if (item === null) return <Empty>Item not found.</Empty>;
  return <Editor key={item.id} kind={item.kind} item={item} />;
}

type Item = NonNullable<ReturnType<typeof useAuthedQuery<typeof api.adminContent.get>>>;

function Editor({ kind, item }: { kind: Kind; item?: Item }) {
  const router = useRouter();
  const pathname = usePathname();
  const meta = KINDS.find((k) => k.kind === kind)!;
  const list = useAuthedQuery(api.adminContent.list, { kind });
  const save = useMutation(api.adminContent.save);
  const publish = useMutation(api.adminContent.setPublished);
  const remove = useMutation(api.adminContent.remove);
  const [f, setF] = useState({
    title: item?.title ?? "",
    slug: item?.slug ?? "",
    body: item?.body ?? "",
    category: item?.category ?? "",
    order: String(item?.order ?? 0),
    seoTitle: item?.seoTitle ?? "",
    seoDescription: item?.seoDescription ?? "",
  });
  const [slugTouched, setSlugTouched] = useState(!!item);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState(false);
  const hasCategory = kind === "help_article" || kind === "usecase_faq";
  const hasSeo = kind === "help_article" || kind === "help_category";
  const back = `${pathname}?kind=${kind}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const id = await save({
        id: item?.id,
        kind,
        slug: f.slug,
        title: f.title,
        body: f.body,
        category: hasCategory ? f.category : undefined,
        seoTitle: hasSeo ? f.seoTitle : undefined,
        seoDescription: hasSeo ? f.seoDescription : undefined,
        order: Number(f.order),
      });
      toast.success(item ? "Saved" : "Draft created");
      if (!item) router.replace(`${pathname}?id=${id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  const url = item && item.status === "published" ? publicUrl(kind, item.slug, item.category) : null;

  return (
    <div className="space-y-6">
      <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-navy-900">
        <ArrowLeft className="size-4" /> {meta.label}
      </Link>
      <PageHeader
        title={item ? item.title : `New ${meta.one}`}
        description={
          item && (
            <span className="flex flex-wrap items-center gap-2">
              <Tag tone={item.status === "published" ? "success" : "neutral"}>{item.status === "published" ? "Published" : "Draft"}</Tag>
              updated {fmtDateTime(item.updatedAt)}
              {url && (
                <a href={url} target="_blank" rel="noopener noreferrer" className="text-emerald-700 hover:underline">
                  View on site
                </a>
              )}
            </span>
          )
        }
        actions={
          item && (
            <>
              <Button variant="outline" onClick={() => void publish({ id: item.id, published: item.status !== "published" }).catch((e) => toast.error(errorMessage(e)))}>
                {item.status === "published" ? "Unpublish" : "Publish"}
              </Button>
              <FormDialog
                trigger={<Button variant="outline" className="border-red-300 text-red-700 hover:bg-red-50">Delete</Button>}
                title={`Delete "${item.title}"?`}
                description="It disappears from the site at once. The text is kept in the audit log."
                tone="danger"
                fields={[{ name: "reason", label: "Reason (audit log)", kind: "textarea" }]}
                submitLabel="Delete"
                success="Deleted"
                onSubmit={async (v) => {
                  await remove({ id: item.id, reason: v.reason! });
                  router.replace(back);
                }}
              />
            </>
          )
        }
      />
      <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="c-title">{kind === "faq" || kind === "usecase_faq" ? "Question" : "Title"}</Label>
              <Input
                id="c-title"
                value={f.title}
                maxLength={140}
                onChange={(e) => setF((x) => ({ ...x, title: e.target.value, slug: slugTouched ? x.slug : slugify(e.target.value) }))}
                className="h-11"
              />
            </div>
            <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="c-body">{kind === "faq" || kind === "usecase_faq" ? "Answer" : kind === "help_category" ? "Description" : "Article"}</Label>
                  <button type="button" onClick={() => setPreview((v) => !v)} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline lg:hidden">
                    <Eye className="size-3.5" /> {preview ? "Edit" : "Preview"}
                  </button>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <Textarea
                    id="c-body"
                    value={f.body}
                    onChange={(e) => setF((x) => ({ ...x, body: e.target.value }))}
                    rows={kind === "help_article" ? 22 : 10}
                    className={cn("font-mono text-sm", preview && "hidden lg:block")}
                    spellCheck
                  />
                  <div className={cn("max-h-[560px] overflow-y-auto rounded-lg border bg-surface p-4", !preview && "hidden lg:block")} aria-label="Preview">
                    {f.body.trim() ? <Markdown source={f.body} /> : <p className="text-sm text-muted-foreground">The preview appears here.</p>}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Markdown: <code>## Heading</code>, <code>- bullet</code>, <code>1. step</code>, <code>**bold**</code>, <code>`code`</code>, <code>[link](/fees)</code>. Links must start with / or https://. HTML isn&apos;t allowed.
                </p>
              </div>
          </div>
        </Card>
        <div className="space-y-6">
          <Card title="Settings">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="c-slug">Slug</Label>
                <Input
                  id="c-slug"
                  value={f.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setF((x) => ({ ...x, slug: e.target.value.toLowerCase() }));
                  }}
                  className="h-10 font-mono text-sm"
                />
                {item?.status === "published" && f.slug !== item.slug && <p className="text-xs text-amber-700">Changing the slug of a published page breaks links to it.</p>}
              </div>
              {hasCategory && (
                <div className="space-y-1.5">
                  <Label htmlFor="c-cat">{kind === "usecase_faq" ? "Use-case page" : "Category"}</Label>
                  <select id="c-cat" value={f.category} onChange={(e) => setF((x) => ({ ...x, category: e.target.value }))} className="h-10 w-full rounded-md border bg-white px-3 text-sm">
                    <option value="">Choose…</option>
                    {list?.categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="c-order">Order</Label>
                <Input id="c-order" inputMode="numeric" value={f.order} onChange={(e) => setF((x) => ({ ...x, order: e.target.value.replace(/\D/g, "") }))} className="h-10 w-28" />
                <p className="text-xs text-muted-foreground">Lower numbers come first.</p>
              </div>
            </div>
          </Card>
          {hasSeo && (
            <Card title="Search engines" description="Optional. Defaults to the title.">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <Label htmlFor="c-seot">SEO title</Label>
                    <span className="text-xs text-muted-foreground tabular-nums">{f.seoTitle.length}/70</span>
                  </div>
                  <Input id="c-seot" maxLength={70} value={f.seoTitle} onChange={(e) => setF((x) => ({ ...x, seoTitle: e.target.value }))} className="h-10" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <Label htmlFor="c-seod">SEO description</Label>
                    <span className="text-xs text-muted-foreground tabular-nums">{f.seoDescription.length}/170</span>
                  </div>
                  <Textarea id="c-seod" rows={3} maxLength={170} value={f.seoDescription} onChange={(e) => setF((x) => ({ ...x, seoDescription: e.target.value }))} />
                </div>
              </div>
            </Card>
          )}
          <FormError message={error} />
          <Button type="submit" disabled={pending} className="w-full bg-emerald-600 text-white hover:bg-emerald-700">
            {pending && <Loader2 className="size-4 animate-spin" />} {item ? "Save changes" : "Create draft"}
          </Button>
        </div>
      </form>
    </div>
  );
}
