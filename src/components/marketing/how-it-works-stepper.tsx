"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { BadgeCheck, FileSignature, HandCoins, PackageCheck, SearchCheck } from "lucide-react";
import { USE_CASE_PAGES } from "@/content/usecases";
import { GENERAL_STEPS } from "@/content/steps";
import { cn } from "@/lib/utils";

const ICONS = [FileSignature, HandCoins, PackageCheck, SearchCheck, BadgeCheck];


/** 5-step animated stepper with category tabs (§4 shared component). */
export function HowItWorksStepper({ withTabs = true, initialSlug }: { withTabs?: boolean; initialSlug?: string }) {
  const reduce = useReducedMotion();
  const [slug, setSlug] = useState<string>(initialSlug ?? "general");
  const [active, setActive] = useState(0);
  const steps = slug === "general" ? GENERAL_STEPS : (USE_CASE_PAGES.find((u) => u.slug === slug)?.steps ?? GENERAL_STEPS);
  const tabs = [{ slug: "general", name: "Any deal" }, ...USE_CASE_PAGES.map((u) => ({ slug: u.slug, name: u.name }))];

  return (
    <div>
      {withTabs && (
        <div role="tablist" aria-label="Deal type" className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.slug}
              role="tab"
              aria-selected={slug === t.slug}
              onClick={() => {
                setSlug(t.slug);
                setActive(0);
              }}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                slug === t.slug
                  ? "border-navy-900 bg-navy-900 text-white"
                  : "border-border bg-white text-muted-foreground hover:border-navy-300 hover:text-foreground",
              )}
            >
              {t.name}
            </button>
          ))}
        </div>
      )}
      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
        <ol className="relative space-y-2">
          {steps.map((s, i) => {
            const Icon = ICONS[i] ?? BadgeCheck;
            const on = i === active;
            return (
              <li key={s.title}>
                <button
                  type="button"
                  onClick={() => setActive(i)}
                  onMouseEnter={() => setActive(i)}
                  aria-current={on ? "step" : undefined}
                  className={cn(
                    "flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-all",
                    on ? "border-emerald-300 bg-emerald-50 shadow-sm" : "border-transparent hover:bg-surface",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors",
                      on ? "bg-emerald-600 text-white" : "bg-navy-50 text-navy-600",
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <span>
                    <span className="block font-mono text-xs text-muted-foreground">Step {i + 1}</span>
                    <span className="block font-heading font-semibold text-navy-900">{s.title}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="relative min-h-64 overflow-hidden rounded-3xl bg-navy-900 p-8 text-white lg:p-10">
          <div className="absolute -top-20 -right-20 size-64 rounded-full bg-emerald-500/20 blur-3xl" aria-hidden />
          <AnimatePresence mode="wait">
            <motion.div
              key={`${slug}-${active}`}
              initial={reduce ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -12 }}
              transition={{ duration: 0.3 }}
              className="relative"
            >
              <p className="font-mono text-sm text-emerald-300">
                Step {active + 1} of {steps.length}
              </p>
              <h3 className="mt-3 text-2xl font-bold">{steps[active]?.title}</h3>
              <p className="mt-4 text-lg leading-relaxed text-navy-100">{steps[active]?.body}</p>
              <div className="mt-8 flex gap-1.5" aria-hidden>
                {steps.map((_, i) => (
                  <span key={i} className={cn("h-1.5 flex-1 rounded-full", i <= active ? "bg-emerald-400" : "bg-white/15")} />
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
