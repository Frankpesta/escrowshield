"use client";

import { useState, type ReactNode } from "react";
import { Inbox, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/convex-error";
import { cn } from "@/lib/utils";

/** Building blocks shared by the admin money screens (M5). */

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">{title}</h1>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, description, actions, children, className }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-white", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
          <div>
            {title && <h2 className="font-semibold text-navy-900">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
      <Inbox className="size-7" />
      <p>{children}</p>
    </div>
  );
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-lg" />
      ))}
    </div>
  );
}

/** Label / value rows. */
export function Facts({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-[max-content_1fr]", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 font-medium text-navy-900">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Amount({ value, symbol, className }: { value: string | null | undefined; symbol: string; className?: string }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cn("font-mono tabular-nums", className)}>
      {value} <span className="text-muted-foreground">{symbol}</span>
    </span>
  );
}

export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warning" | "danger" | "success" | "info" }) {
  const tones = {
    neutral: "bg-slate-100 text-slate-700",
    warning: "bg-amber-100 text-amber-900",
    danger: "bg-red-100 text-red-800",
    success: "bg-emerald-100 text-emerald-800",
    info: "bg-sky-100 text-sky-800",
  };
  return <span className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}

export type FieldSpec = {
  name: string;
  label: string;
  kind?: "text" | "textarea" | "choice";
  /** For kind "choice": segmented buttons. */
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: ReactNode;
  optional?: boolean;
  mono?: boolean;
  defaultValue?: string;
  inputMode?: "decimal" | "text";
  /** Adds a small button that fills this value in. */
  fill?: { label: string; value: string };
};

/**
 * Dialog with a few fields and one submit action. Shows the server's error message inline
 * and a toast on success. Used for every admin money action, so they all behave the same.
 */
export function FormDialog({
  trigger,
  title,
  description,
  fields,
  submitLabel,
  tone = "default",
  onSubmit,
  success,
  children,
}: {
  trigger: ReactNode;
  title: string;
  description?: ReactNode;
  fields: FieldSpec[];
  submitLabel: string;
  tone?: "default" | "danger";
  onSubmit: (values: Record<string, string>) => Promise<unknown>;
  success?: string;
  children?: ReactNode;
}) {
  const initial = () => Object.fromEntries(fields.map((f) => [f.name, f.defaultValue ?? ""]));
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function change(next: boolean) {
    if (next) {
      setValues(initial());
      setError(null);
    }
    setOpen(next);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const missing = fields.find((f) => !f.optional && !values[f.name]?.trim());
    if (missing) {
      setError(`${missing.label} is required.`);
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onSubmit(values);
      setOpen(false);
      if (success) toast.success(success);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {children}
          {fields.map((f) => (
            <div key={f.name} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={`fd-${f.name}`}>
                  {f.label}
                  {f.optional && <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
                </Label>
                {f.fill && (
                  <button
                    type="button"
                    className="text-xs font-medium text-emerald-700 hover:underline"
                    onClick={() => setValues((v) => ({ ...v, [f.name]: f.fill!.value }))}
                  >
                    {f.fill.label}
                  </button>
                )}
              </div>
              {f.kind === "choice" ? (
                <div role="radiogroup" aria-label={f.label} className="flex flex-wrap gap-2">
                  {f.options?.map((o) => {
                    const on = values[f.name] === o.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setValues((v) => ({ ...v, [f.name]: o.value }))}
                        className={cn(
                          "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
                          on ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "bg-white text-muted-foreground hover:text-navy-900",
                        )}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              ) : f.kind === "textarea" ? (
                <Textarea
                  id={`fd-${f.name}`}
                  value={values[f.name] ?? ""}
                  placeholder={f.placeholder}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                  rows={3}
                />
              ) : (
                <Input
                  id={`fd-${f.name}`}
                  value={values[f.name] ?? ""}
                  placeholder={f.placeholder}
                  inputMode={f.inputMode}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                  className={cn("h-10", f.mono && "font-mono")}
                />
              )}
              {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
            </div>
          ))}
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={pending}
              className={tone === "danger" ? "bg-red-600 text-white hover:bg-red-700" : "bg-emerald-600 text-white hover:bg-emerald-700"}
            >
              {pending && <Loader2 className="size-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
