import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Es-crow brand mark: an "E" monogram on a deep-navy tile. The E's middle bar is lifted out as a
 * separate emerald pill — the hyphen in "Es-crow" and the funds held safely between two parties.
 * Solid fills only (no gradient ids), so every copy renders even inside hidden menus.
 * Keep in sync with src/app/icon.svg and scripts/brand-icons.mjs.
 */
export function BrandMark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={cn("size-9 shrink-0", className)}>
      <rect width="40" height="40" rx="11" fill={onDark ? "#17305C" : "#0B1830"} />
      {/* soft top sheen */}
      <path d="M11 0h18a11 11 0 0 1 11 11v3C29 9.5 11 9.5 0 14v-3A11 11 0 0 1 11 0Z" fill="#fff" opacity={onDark ? 0.07 : 0.06} />
      <rect x="0.5" y="0.5" width="39" height="39" rx="10.5" fill="none" stroke="#fff" strokeOpacity={onDark ? 0.16 : 0.08} />
      {/* the E: stem with top and bottom arms */}
      <path d="M14 10h13a2.5 2.5 0 0 1 0 5H16v10h11a2.5 2.5 0 0 1 0 5H14a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3Z" fill="#fff" />
      {/* the held middle: the hyphen */}
      <rect x="19" y="17.5" width="8.5" height="5" rx="2.5" fill="#34D399" />
    </svg>
  );
}

/** The "Es-crow" wordmark, with the hyphen drawn as the same emerald pill as the mark. */
export function Wordmark({ tone = "light", className }: { tone?: "light" | "dark"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex items-center font-heading text-[1.2rem] leading-none font-bold tracking-[-0.03em]",
        tone === "light" ? "text-white" : "text-navy-900",
        className,
      )}
    >
      Es
      <span className="mx-[0.09em] inline-block h-[0.17em] w-[0.46em] translate-y-[0.06em] rounded-full bg-emerald-400" />
      crow
    </span>
  );
}

export function Logo({
  href = "/",
  tone = "light",
  className,
}: {
  href?: string;
  /** "light" = on a dark background (white wordmark); "dark" = on a light background. */
  tone?: "light" | "dark";
  className?: string;
}) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5", className)} aria-label="Es-crow home">
      <BrandMark onDark={tone === "light"} />
      <Wordmark tone={tone} />
    </Link>
  );
}
