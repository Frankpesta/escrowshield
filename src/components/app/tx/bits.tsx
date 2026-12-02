"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { STATUS_META } from "../../../../convex/lib/txRules";
import type { TxStatus } from "../../../../convex/lib/transitions";
import { truncateMiddle } from "@/lib/format";
import { cn } from "@/lib/utils";

const TONES = {
  neutral: "bg-slate-100 text-slate-700 ring-slate-200",
  info: "bg-sky-50 text-sky-800 ring-sky-200",
  warning: "bg-amber-50 text-amber-900 ring-amber-200",
  success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  danger: "bg-red-50 text-red-800 ring-red-200",
  action: "bg-navy-900 text-white ring-navy-900",
} as const;

/** One fixed colour map for status pills, everywhere (spec §5 UX rules). */
export function StatusPill({ status, className }: { status: TxStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset", TONES[m.tone], className)}>
      {m.label}
    </span>
  );
}

export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={done ? "Copied" : label}
      title={done ? "Copied" : label}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground", className)}
    >
      {done ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
    </button>
  );
}

/** Address or hash: mono, middle-truncated (unless `full`), with a copy button. */
export function MonoValue({ value, full, href, className }: { value: string; full?: boolean; href?: string; className?: string }) {
  const text = full ? value : truncateMiddle(value, 10, 8);
  return (
    <span className={cn("inline-flex max-w-full min-w-0 items-center gap-1", className)}>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="font-mono text-sm break-all text-emerald-700 hover:underline" title={value}>
          {text}
        </a>
      ) : (
        <span className="font-mono text-sm break-all" title={value}>
          {text}
        </span>
      )}
      <CopyButton value={value} />
    </span>
  );
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function formatLeft(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

/** Live countdown to `to` (ms), ticking every second. */
export function Countdown({ to, className, expiredText = "Expired" }: { to: number; className?: string; expiredText?: string }) {
  const now = useNow(1000);
  const left = to - now;
  return (
    <span className={cn("font-mono tabular-nums", left <= 0 && "text-destructive", className)} suppressHydrationWarning>
      {left <= 0 ? expiredText : formatLeft(left)}
    </span>
  );
}

export { useNow };
