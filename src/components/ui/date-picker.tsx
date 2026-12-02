"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Date picker with a calendar popover. The value is a plain "YYYY-MM-DD" string
 * (empty when unset), the same shape a native date input gives. All maths is in UTC,
 * so a date never shifts with the viewer's time zone.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
function parseIso(s: string | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return toIso(ms) === s ? ms : null;
}
const todayUtc = () => {
  const n = new Date();
  return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
};
const ymOf = (ms: number) => ({ y: new Date(ms).getUTCFullYear(), m: new Date(ms).getUTCMonth() });
const addMonths = (ms: number, n: number) => {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(d.getUTCDate(), last));
};

export function formatDateLong(iso: string) {
  const ms = parseIso(iso);
  return ms === null ? "" : new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

type Props = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Earliest / latest selectable day, "YYYY-MM-DD". */
  min?: string;
  max?: string;
  placeholder?: string;
  /** Month shown when there's no value yet, "YYYY-MM-DD". Defaults to today, clamped to min/max. */
  defaultMonth?: string;
  disabled?: boolean;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

export function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  defaultMonth,
  disabled,
  className,
  ...aria
}: Props) {
  const minMs = parseIso(min);
  const maxMs = parseIso(max);
  const selected = parseIso(value);
  const clamp = (ms: number) => Math.min(maxMs ?? Infinity, Math.max(minMs ?? -Infinity, ms));

  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState<number>(() => clamp(selected ?? parseIso(defaultMonth) ?? todayUtc()));
  const grid = useRef<HTMLDivElement>(null);
  const keyboardMove = useRef(false);

  const view = ymOf(focused);
  const thisYear = new Date().getFullYear();
  const yearFrom = minMs !== null ? ymOf(minMs).y : thisYear - 120;
  const yearTo = maxMs !== null ? ymOf(maxMs).y : thisYear + 10;
  const years = useMemo(() => Array.from({ length: yearTo - yearFrom + 1 }, (_, i) => yearTo - i), [yearFrom, yearTo]);

  const cells = useMemo(() => {
    const first = Date.UTC(view.y, view.m, 1);
    const lead = (new Date(first).getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    return Array.from({ length: 42 }, (_, i) => (i < lead || i >= lead + days ? null : first + (i - lead) * DAY));
  }, [view.y, view.m]);

  const outOfRange = (ms: number) => (minMs !== null && ms < minMs) || (maxMs !== null && ms > maxMs);
  const canPrev = minMs === null || Date.UTC(view.y, view.m, 1) > minMs;
  const canNext = maxMs === null || Date.UTC(view.y, view.m + 1, 1) <= maxMs;
  const today = todayUtc();

  // After keyboard navigation, move DOM focus to the newly focused day.
  useEffect(() => {
    if (!open || !keyboardMove.current) return;
    keyboardMove.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  }, [focused, open]);

  function openChange(next: boolean) {
    if (next) setFocused(clamp(selected ?? parseIso(defaultMonth) ?? todayUtc()));
    setOpen(next);
  }

  function pick(ms: number) {
    if (outOfRange(ms)) return;
    onChange(toIso(ms));
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const moves: Record<string, () => number> = {
      ArrowLeft: () => focused - DAY,
      ArrowRight: () => focused + DAY,
      ArrowUp: () => focused - 7 * DAY,
      ArrowDown: () => focused + 7 * DAY,
      Home: () => focused - ((new Date(focused).getUTCDay() + 6) % 7) * DAY,
      End: () => focused + (6 - ((new Date(focused).getUTCDay() + 6) % 7)) * DAY,
      PageUp: () => addMonths(focused, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focused, e.shiftKey ? 12 : 1),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    keyboardMove.current = true;
    setFocused(clamp(move()));
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          data-invalid={aria["aria-invalid"] || undefined}
          aria-describedby={aria["aria-describedby"]}
          aria-haspopup="dialog"
          className={cn(
            "flex h-11 w-full items-center gap-2.5 rounded-lg border border-input bg-white px-3 text-left text-base transition-colors outline-none hover:border-navy-300 focus-visible:border-emerald-500 focus-visible:ring-3 focus-visible:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 data-invalid:border-destructive data-invalid:ring-3 data-invalid:ring-destructive/20 data-[state=open]:border-emerald-500 data-[state=open]:ring-3 data-[state=open]:ring-emerald-500/20 md:text-sm",
            className,
          )}
        >
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
          <span className={cn("flex-1 truncate", !selected && "text-muted-foreground")}>{selected !== null ? formatDateLong(value) : placeholder}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="w-[19.5rem] gap-3 rounded-xl p-3 shadow-lg"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
        }}
      >
        <div className="flex items-center gap-1.5">
          <NavButton label="Previous month" disabled={!canPrev} onClick={() => setFocused(clamp(addMonths(focused, -1)))}>
            <ChevronLeft className="size-4" />
          </NavButton>
          <MiniSelect
            label="Month"
            value={view.m}
            onChange={(m) => setFocused(clamp(addMonths(focused, m - view.m)))}
            options={MONTHS.map((name, i) => ({
              value: i,
              label: name,
              disabled: (minMs !== null && Date.UTC(view.y, i + 1, 0) < minMs) || (maxMs !== null && Date.UTC(view.y, i, 1) > maxMs),
            }))}
            className="flex-[1.4]"
          />
          <MiniSelect
            label="Year"
            value={view.y}
            onChange={(y) => setFocused(clamp(addMonths(focused, (y - view.y) * 12)))}
            options={years.map((y) => ({ value: y, label: String(y) }))}
            className="flex-1"
          />
          <NavButton label="Next month" disabled={!canNext} onClick={() => setFocused(clamp(addMonths(focused, 1)))}>
            <ChevronRight className="size-4" />
          </NavButton>
        </div>

        <div role="grid" aria-label={`${MONTHS[view.m]} ${view.y}`} ref={grid} onKeyDown={onKeyDown}>
          <div role="row" className="mb-1 grid grid-cols-7">
            {WEEKDAYS.map((w) => (
              <span key={w} role="columnheader" className="py-1 text-center text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((ms, i) => {
              if (ms === null) return <span key={i} role="gridcell" aria-hidden className="size-10" />;
              const isSel = ms === selected;
              const isToday = ms === today;
              const off = outOfRange(ms);
              return (
                <span key={i} role="gridcell" aria-selected={isSel}>
                  <button
                    type="button"
                    data-day={ms}
                    tabIndex={ms === focused ? 0 : -1}
                    disabled={off}
                    onClick={() => pick(ms)}
                    aria-label={formatDateLong(toIso(ms))}
                    aria-current={isToday ? "date" : undefined}
                    className={cn(
                      "relative flex size-10 items-center justify-center rounded-lg text-sm tabular-nums transition-colors outline-none",
                      "focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1",
                      isSel
                        ? "bg-emerald-600 font-semibold text-white shadow-sm hover:bg-emerald-600"
                        : off
                          ? "cursor-not-allowed text-muted-foreground/40"
                          : "text-navy-900 hover:bg-emerald-50 hover:text-emerald-900",
                      isToday && !isSel && "font-semibold text-emerald-700",
                    )}
                  >
                    {new Date(ms).getUTCDate()}
                    {isToday && !isSel && <span className="absolute bottom-1.5 size-1 rounded-full bg-emerald-500" />}
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        <p className="border-t pt-2.5 text-[11px] text-muted-foreground">Use the arrow keys to move, Page Up/Down to change month.</p>
      </PopoverContent>
    </Popover>
  );
}

function NavButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-input text-navy-700 transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:pointer-events-none disabled:opacity-35"
    >
      {children}
    </button>
  );
}

function MiniSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  options: { value: number; label: string; disabled?: boolean }[];
  className?: string;
}) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-input bg-white pr-7 pl-2.5 text-sm font-medium text-navy-900 outline-none hover:bg-muted/50 focus-visible:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/20"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
