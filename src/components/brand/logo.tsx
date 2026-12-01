import Link from "next/link";
import { cn } from "@/lib/utils";

export function ShieldMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <path d="M16 2.5 4.5 6.8v8.4c0 7.3 4.9 12.6 11.5 14.3 6.6-1.7 11.5-7 11.5-14.3V6.8L16 2.5Z" fill="#10B981" />
      <path
        d="M16 5.3 7.2 8.6v6.6c0 5.8 3.8 10.1 8.8 11.6V5.3Z"
        fill="#047857"
        opacity="0.55"
      />
      <path d="m11 16.2 3.4 3.4 6.8-7" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({
  href = "/",
  tone = "light",
  className,
}: {
  href?: string;
  tone?: "light" | "dark";
  className?: string;
}) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5", className)} aria-label="EscrowShield home">
      <ShieldMark />
      <span
        className={cn(
          "font-heading text-lg font-bold tracking-tight",
          tone === "light" ? "text-white" : "text-navy-900",
        )}
      >
        EscrowShield
      </span>
    </Link>
  );
}
