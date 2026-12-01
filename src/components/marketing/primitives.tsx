import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FadeUp } from "./motion";

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-7xl px-5 lg:px-8", className)}>{children}</div>;
}

export function Section({
  id,
  tone = "white",
  className,
  children,
}: {
  id?: string;
  tone?: "white" | "surface" | "navy";
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn(
        "py-20 lg:py-28",
        tone === "surface" && "bg-surface",
        tone === "navy" && "bg-hero text-white",
        className,
      )}
    >
      <Container>{children}</Container>
    </section>
  );
}

export function Eyebrow({ children, tone = "light" }: { children: ReactNode; tone?: "light" | "dark" }) {
  return (
    <p
      className={cn(
        "font-heading text-sm font-semibold tracking-wide uppercase",
        tone === "dark" ? "text-emerald-300" : "text-emerald-700",
      )}
    >
      {children}
    </p>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  intro,
  align = "left",
  tone = "light",
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  intro?: ReactNode;
  align?: "left" | "center";
  tone?: "light" | "dark";
  className?: string;
}) {
  return (
    <FadeUp className={cn("max-w-3xl", align === "center" && "mx-auto text-center", className)}>
      {eyebrow && <Eyebrow tone={tone}>{eyebrow}</Eyebrow>}
      <h2
        className={cn(
          "mt-3 text-3xl font-bold text-balance sm:text-4xl",
          tone === "dark" ? "text-white" : "text-navy-900",
        )}
      >
        {title}
      </h2>
      {intro && (
        <p className={cn("mt-4 text-lg", tone === "dark" ? "text-navy-100" : "text-muted-foreground")}>{intro}</p>
      )}
    </FadeUp>
  );
}

/** Navy hero band used by every inner page. */
export function PageHero({
  eyebrow,
  title,
  intro,
  children,
  breadcrumbs,
}: {
  eyebrow?: string;
  title: ReactNode;
  intro?: ReactNode;
  children?: ReactNode;
  breadcrumbs?: { href: string; label: string }[];
}) {
  return (
    <section className="bg-hero text-white">
      <Container className="py-16 lg:py-24">
        {breadcrumbs && <Breadcrumbs items={breadcrumbs} tone="dark" />}
        <div className="max-w-3xl">
          {eyebrow && <Eyebrow tone="dark">{eyebrow}</Eyebrow>}
          <h1 className="mt-3 text-4xl font-bold text-balance sm:text-5xl">{title}</h1>
          {intro && <p className="mt-5 text-lg text-navy-100">{intro}</p>}
        </div>
        {children && <div className="mt-10">{children}</div>}
      </Container>
    </section>
  );
}

export function Breadcrumbs({
  items,
  tone = "light",
}: {
  items: { href: string; label: string }[];
  tone?: "light" | "dark";
}) {
  return (
    <nav aria-label="Breadcrumb" className="mb-6">
      <ol className={cn("flex flex-wrap items-center gap-1 text-sm", tone === "dark" ? "text-navy-200" : "text-muted-foreground")}>
        <li>
          <Link href="/" className="hover:underline">
            Home
          </Link>
        </li>
        {items.map((item, i) => (
          <li key={item.href} className="flex items-center gap-1">
            <ChevronRight className="size-3.5 opacity-60" />
            {i === items.length - 1 ? (
              <span aria-current="page" className={tone === "dark" ? "text-white" : "text-foreground"}>
                {item.label}
              </span>
            ) : (
              <Link href={item.href} className="hover:underline">
                {item.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PrimaryCta({ href = "/signup", children = "Start a transaction" }: { href?: string; children?: ReactNode }) {
  return (
    <Button asChild size="lg" className="h-12 bg-emerald-500 px-6 font-semibold text-navy-950 hover:bg-emerald-400">
      <Link href={href}>
        {children} <ArrowRight className="size-4" />
      </Link>
    </Button>
  );
}

export function SecondaryCta({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      asChild
      size="lg"
      variant="outline"
      className="h-12 border-white/25 bg-transparent px-6 text-white hover:bg-white/10 hover:text-white"
    >
      <Link href={href}>{children}</Link>
    </Button>
  );
}

export function CtaBand({
  title = "Your next deal deserves a shield.",
  body = "Set up a transaction in under three minutes. Invite the other party with a link.",
}: {
  title?: string;
  body?: string;
}) {
  return (
    <section className="bg-surface py-20">
      <Container>
        <FadeUp className="bg-hero relative overflow-hidden rounded-3xl px-8 py-14 text-center sm:px-16">
          <h2 className="text-3xl font-bold text-balance text-white sm:text-4xl">{title}</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-navy-100">{body}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <PrimaryCta />
            <SecondaryCta href="/how-it-works">See how it works</SecondaryCta>
          </div>
        </FadeUp>
      </Container>
    </section>
  );
}

export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return (
    <script
      type="application/ld+json"
      // JSON.stringify output with "<" escaped cannot break out of the script tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

export function Callout({ title, children, tone = "info" }: { title?: string; children: ReactNode; tone?: "info" | "warning" }) {
  return (
    <div
      className={cn(
        "rounded-2xl border p-5",
        tone === "info" ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-amber-200 bg-amber-50 text-amber-950",
      )}
    >
      {title && <p className="font-heading font-semibold">{title}</p>}
      <div className={cn("text-sm leading-relaxed", title && "mt-1")}>{children}</div>
    </div>
  );
}
