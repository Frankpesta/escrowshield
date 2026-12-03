import { cn } from "@/lib/utils";

/** White card used by every settings section. */
export function Section({ title, description, children, className }: { title: string; description?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border bg-white p-5 sm:p-6", className)}>
      <h2 className="font-semibold text-navy-900">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
