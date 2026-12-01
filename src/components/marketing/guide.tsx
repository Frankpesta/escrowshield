import { CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Long-form guide layout: sticky table of contents + numbered sections + checklists. */
export type GuideSection = { id: string; title: string; body: ReactNode; checklist?: string[] };

export function Guide({ sections, aside }: { sections: GuideSection[]; aside?: ReactNode }) {
  return (
    <div className="grid gap-12 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="On this page" className="hidden lg:block">
        <div className="sticky top-24">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">On this page</p>
          <ol className="mt-3 space-y-2 border-l text-sm">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="-ml-px block border-l border-transparent pl-4 text-muted-foreground hover:border-emerald-500 hover:text-navy-900">
                  {i + 1}. {s.title}
                </a>
              </li>
            ))}
          </ol>
          {aside && <div className="mt-8">{aside}</div>}
        </div>
      </nav>
      <div className="max-w-3xl space-y-14">
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="scroll-mt-24">
            <p className="font-mono text-sm text-emerald-700">{String(i + 1).padStart(2, "0")}</p>
            <h2 className="mt-1 text-2xl font-bold text-navy-900 sm:text-3xl">{s.title}</h2>
            <div className="mt-4 space-y-4 text-lg leading-relaxed text-muted-foreground">{s.body}</div>
            {s.checklist && <Checklist items={s.checklist} className="mt-6" />}
          </section>
        ))}
      </div>
    </div>
  );
}

export function Checklist({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cn("space-y-2 rounded-2xl border bg-surface p-5", className)}>
      {items.map((it) => (
        <li key={it} className="flex gap-3 text-navy-900">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}
