"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Small, dependency-free charts for the admin console, built to the dataviz specs:
 * one validated series hue (emerald-600 on white), 2px lines, 10% area wash, solid
 * hairline grid, 4px rounded data-ends, crosshair + tooltip, keyboard access and a
 * table view. Text always uses text tokens, never the series colour.
 */

const SERIES = "#059669"; // emerald-600 — validated: lightness, chroma, contrast vs #fff
const GRID = "#e2e8f0"; // --border
const AXIS_TEXT = "#5b6b85"; // --muted-foreground

export const fmtUsdCompact = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: Math.abs(cents) >= 1_000_000 ? "compact" : "standard", maximumFractionDigits: Math.abs(cents) >= 1_000_000 ? 1 : 0 }).format(cents / 100);
/** Axis ticks in one style: compact ($10K) when the top tick is $10,000 or more, else full. */
const fmtAxisUsd = (cents: number, topCents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: topCents >= 1_000_000 ? "compact" : "standard", maximumFractionDigits: 0 }).format(cents / 100);
export const fmtUsdFull = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const fmtDayLong = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** Clean axis ticks: 0 and multiples of 1/2/5 × 10^n, about `count` of them. */
function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

// ───────────────────────── Area chart (one series over time) ─────────────────────────

export type TimePoint = { x: number; y: number; note?: string };

export function AreaChart({
  data,
  label,
  formatAxis,
  formatValue = fmtUsdFull,
  height = 240,
  dim = false,
}: {
  data: TimePoint[];
  /** Accessible name, e.g. "Funded volume per day". */
  label: string;
  formatAxis?: (v: number) => string;
  formatValue?: (v: number) => string;
  height?: number;
  /** Refetching: keep the frame at reduced opacity. */
  dim?: boolean;
}) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const gradId = useId();

  const max = Math.max(0, ...data.map((d) => d.y));
  const ticks = niceTicks(max);
  const top = ticks.at(-1) || 1;
  // One tick style per axis: compact for every tick once the axis reaches the compact range.
  const tick = formatAxis ?? ((v: number) => fmtAxisUsd(v, top));
  const m = { t: 12, r: 12, b: 28, l: Math.max(40, Math.max(...ticks.map((t) => tick(t).length)) * 7 + 12) };
  const w = Math.max(0, width - m.l - m.r);
  const h = height - m.t - m.b;
  const x = (i: number) => m.l + (data.length <= 1 ? w / 2 : (i / (data.length - 1)) * w);
  const y = (v: number) => m.t + h - (v / top) * h;
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.y).toFixed(1)}`).join("");
  const area = data.length ? `${line}L${x(data.length - 1).toFixed(1)},${m.t + h}L${x(0).toFixed(1)},${m.t + h}Z` : "";
  // About one x label per 90 px (just the last day on very narrow screens), always including the last day.
  const every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(w / 90))));
  const xLabels = data.map((_, i) => i).filter((i) => (data.length - 1 - i) % every === 0);

  function pick(clientX: number, rect: DOMRect) {
    if (!data.length) return;
    const rel = (clientX - rect.left - m.l) / (w || 1);
    setActive(Math.max(0, Math.min(data.length - 1, Math.round(rel * (data.length - 1)))));
  }
  const a = active !== null ? data[active] : null;
  const total = data.reduce((s, d) => s + d.y, 0);

  return (
    <div className="space-y-2">
      <div ref={wrap} className={cn("relative w-full min-w-0 transition-opacity", dim && "opacity-50")}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={`${label}. Total ${formatValue(total)} over ${data.length} days.`} className="block max-w-full overflow-visible">
            <defs>
              <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={SERIES} stopOpacity={0.14} />
                <stop offset="100%" stopColor={SERIES} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={m.l} x2={m.l + w} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} shapeRendering="crispEdges" />
                <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={AXIS_TEXT} className="tabular-nums">
                  {tick(t)}
                </text>
              </g>
            ))}
            {xLabels.map((i) => (
              <text key={i} x={x(i)} y={height - 8} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} fontSize={11} fill={AXIS_TEXT}>
                {fmtDay(data[i]!.x)}
              </text>
            ))}
            <path d={area} fill={`url(#${gradId})`} />
            <path d={line} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {a && active !== null && (
              <g pointerEvents="none">
                <line x1={x(active)} x2={x(active)} y1={m.t} y2={m.t + h} stroke={AXIS_TEXT} strokeOpacity={0.5} strokeWidth={1} shapeRendering="crispEdges" />
                <circle cx={x(active)} cy={y(a.y)} r={6} fill="#fff" />
                <circle cx={x(active)} cy={y(a.y)} r={4} fill={SERIES} />
              </g>
            )}
            {/* Hit layer: the whole plot, so readers aim at a day, not a 2px line. */}
            <rect
              x={m.l}
              y={m.t}
              width={w}
              height={h}
              fill="transparent"
              tabIndex={0}
              aria-label={`${label}: use the left and right arrow keys to read each day`}
              className="cursor-crosshair outline-none focus-visible:stroke-emerald-500 focus-visible:stroke-2"
              onPointerMove={(e) => pick(e.clientX, (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect())}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive((v) => v ?? data.length - 1)}
              onBlur={() => setActive(null)}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") setActive((v) => Math.max(0, (v ?? data.length) - 1));
                else if (e.key === "ArrowRight") setActive((v) => Math.min(data.length - 1, (v ?? -1) + 1));
                else return;
                e.preventDefault();
              }}
            />
          </svg>
        )}
        {a && active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 min-w-36 rounded-lg border bg-white px-3 py-2 text-sm shadow-lg"
            style={{ left: Math.max(0, Math.min(x(active) - 72, width - 150)), top: Math.max(0, y(a.y) - 72) }}
          >
            <p className="text-base font-semibold text-navy-900 tabular-nums">{formatValue(a.y)}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="inline-block h-0.5 w-3 rounded" style={{ background: SERIES }} />
              {fmtDayLong(a.x)}
              {a.note && ` · ${a.note}`}
            </p>
          </div>
        )}
        {width === 0 && <div style={{ height }} />}
      </div>
      <button type="button" onClick={() => setTable((t) => !t)} className="text-xs font-medium text-emerald-700 hover:underline">
        {table ? "Hide table" : "View as table"}
      </button>
      {table && (
        <div className="max-h-64 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">{label}</caption>
            <thead className="sticky top-0 bg-surface text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">Value</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...data].reverse().map((d) => (
                <tr key={d.x} className="border-t">
                  <td className="px-3 py-1.5">{fmtDayLong(d.x)}</td>
                  <td className="px-3 py-1.5 text-right">
                    {formatValue(d.y)}
                    {d.note && <span className="ml-2 text-xs text-muted-foreground">{d.note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Bar list (parts compared on one baseline) ─────────────────────────

export function BarList({ items, emptyText = "Nothing to show." }: { items: { key: string; label: string; value: number; href?: string; hint?: string }[]; emptyText?: string }) {
  const max = Math.max(0, ...items.map((i) => i.value));
  if (!items.length) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  return (
    <ul className="space-y-1">
      {items.map((it) => {
        const pct = max ? (it.value / max) * 100 : 0;
        const body = (
          <>
            <span className="truncate text-sm text-navy-900">{it.label}</span>
            <span className="flex items-center gap-2">
              <span className="relative h-2.5 flex-1 rounded-r-[4px] bg-transparent" aria-hidden>
                {it.value > 0 && (
                  <span
                    className="absolute inset-y-0 left-0 rounded-r-[4px] transition-[filter] group-hover:brightness-110"
                    style={{ width: `max(${pct}%, 4px)`, background: SERIES }}
                  />
                )}
              </span>
              <span className="min-w-8 shrink-0 text-right text-sm font-semibold text-navy-900 tabular-nums">{it.value}</span>
            </span>
          </>
        );
        const cls = "group grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-center gap-3 rounded-md px-2 py-1.5 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]";
        return (
          <li key={it.key}>
            {it.href ? (
              <Link href={it.href} className={cn(cls, "outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-emerald-500")} title={it.hint} aria-label={`${it.label}: ${it.value}`}>
                {body}
              </Link>
            ) : (
              <div className={cls} title={it.hint}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ───────────────────────── Stat tile ─────────────────────────

export function StatTile({
  label,
  value,
  current,
  previous,
  periodLabel,
  icon,
  footer,
}: {
  label: string;
  value: string;
  /** Raw numbers for the delta (up is good for every KPI here). Omit for a point-in-time stat. */
  current?: number;
  previous?: number;
  periodLabel?: string;
  icon?: ReactNode;
  footer?: ReactNode;
}) {
  let delta: ReactNode = null;
  if (current !== undefined && previous !== undefined) {
    const diff = current - previous;
    const pct = previous > 0 ? Math.round((diff / previous) * 100) : null;
    const up = diff > 0;
    const Icon = diff === 0 ? Minus : up ? ArrowUpRight : ArrowDownRight;
    delta = (
      <p className={cn("mt-1 flex items-center gap-1 text-xs font-medium", diff === 0 ? "text-muted-foreground" : up ? "text-emerald-700" : "text-red-700")}>
        <Icon className="size-3.5" aria-hidden />
        <span>
          {diff === 0 ? "No change" : pct === null ? (up ? "New" : "Down") : `${up ? "+" : "−"}${Math.abs(pct)}%`}
        </span>
        <span className="font-normal text-muted-foreground">vs {periodLabel}</span>
      </p>
    );
  }
  return (
    <div className="rounded-xl border bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {icon && <span className="text-muted-foreground">{icon}</span>}
      </div>
      <p className="mt-2 font-heading text-3xl font-semibold text-navy-900">{value}</p>
      {delta}
      {footer && <div className="mt-1 text-xs text-muted-foreground">{footer}</div>}
    </div>
  );
}
