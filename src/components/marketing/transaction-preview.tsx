"use client";

import { motion, useReducedMotion } from "motion/react";
import { Check, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

const EVENTS = [
  { label: "Terms accepted by both sides", time: "Mon 09:12", done: true },
  { label: "Payment confirmed by EscrowShield", time: "Mon 09:41", done: true, mono: "0.0412 BTC" },
  { label: "Domain pushed — proof uploaded", time: "Mon 14:05", done: true },
  { label: "Buyer accepted the delivery", time: "Tue 10:30", done: true },
  { label: "Payout approved by our team", time: "In review", done: false },
];

/**
 * Illustrative transaction timeline for the home page (clearly labelled as an example).
 * The connecting line draws on as it scrolls into view.
 */
export function TransactionPreview() {
  const reduce = useReducedMotion();
  return (
    <div className="relative mx-auto w-full max-w-md rounded-3xl border border-white/10 bg-white p-6 text-navy-900 shadow-2xl shadow-navy-950/40">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-muted-foreground">ES-7K2QD · Example</p>
          <p className="mt-1 font-heading text-lg font-semibold">northwind.io domain</p>
        </div>
        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Accepted</span>
      </div>
      <div className="mt-4 flex items-baseline justify-between rounded-xl bg-surface px-4 py-3">
        <span className="text-sm text-muted-foreground">Price</span>
        <span className="font-heading font-bold">$2,500.00 <span className="text-sm font-normal text-muted-foreground">· BTC</span></span>
      </div>
      <ol className="relative mt-6 space-y-5 pl-9">
        <motion.span
          aria-hidden
          className="absolute top-2 bottom-2 left-[13px] w-0.5 origin-top bg-emerald-500"
          initial={reduce ? false : { scaleY: 0 }}
          whileInView={{ scaleY: 0.8 }}
          viewport={{ once: true }}
          transition={{ duration: 1.6, ease: "easeInOut" }}
        />
        <span aria-hidden className="absolute top-2 bottom-2 left-[13px] -z-0 w-0.5 bg-border" />
        {EVENTS.map((e, i) => (
          <motion.li
            key={e.label}
            className="relative"
            initial={reduce ? false : { opacity: 0, x: -8 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.25 * i, duration: 0.4 }}
          >
            <span
              className={cn(
                "absolute top-0 -left-9 z-10 flex size-7 items-center justify-center rounded-full border-2",
                e.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-amber-400 bg-white text-amber-500",
              )}
            >
              {e.done ? <Check className="size-3.5" strokeWidth={3} /> : <Clock className="size-3.5" />}
            </span>
            <p className="text-sm font-medium">{e.label}</p>
            <p className="text-xs text-muted-foreground">
              {e.time}
              {e.mono && <span className="ml-2 font-mono">{e.mono}</span>}
            </p>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
