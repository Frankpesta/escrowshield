"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, Menu } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { USE_CASES } from "./use-cases";

const LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/fees", label: "Fees" },
  { href: "/security", label: "Security" },
  { href: "/help", label: "Help" },
];

/** Sticky header with compact height and blurred navy background on scroll (§4). */
export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-50 transition-all",
        scrolled ? "bg-navy-900/85 shadow-lg shadow-navy-950/20 backdrop-blur-md" : "bg-navy-900",
      )}
    >
      <div className={cn("mx-auto flex max-w-7xl items-center gap-8 px-5 transition-all lg:px-8", scrolled ? "h-14" : "h-18")}>
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <Popover>
            <PopoverTrigger className="inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm font-medium text-navy-100 hover:text-white">
              Use cases <ChevronDown className="size-4" />
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[560px] p-3">
              <div className="grid grid-cols-2 gap-1">
                {USE_CASES.map((u) => (
                  <Link key={u.slug} href={`/escrow/${u.slug}`} className="flex gap-3 rounded-lg p-3 hover:bg-surface">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                      <u.icon className="size-5" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-navy-900">{u.name}</span>
                      <span className="block text-xs text-muted-foreground">{u.tagline}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-sm font-medium text-navy-100 hover:text-white">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 lg:flex">
          <Button asChild variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild className="bg-emerald-500 font-semibold text-navy-950 hover:bg-emerald-400">
            <Link href="/signup">Start a transaction</Link>
          </Button>
        </div>
        <Sheet>
          <SheetTrigger className="ml-auto rounded-md p-2 text-white lg:hidden" aria-label="Open menu">
            <Menu className="size-6" />
          </SheetTrigger>
          <SheetContent side="right" className="w-full border-0 bg-navy-900 text-white sm:max-w-sm">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <nav aria-label="Mobile" className="flex flex-col gap-1 p-6 pt-14">
              <p className="px-3 text-xs font-semibold tracking-wider text-navy-300 uppercase">Use cases</p>
              {USE_CASES.map((u) => (
                <Link key={u.slug} href={`/escrow/${u.slug}`} className="rounded-md px-3 py-2.5 text-navy-50 hover:bg-white/10">
                  {u.name}
                </Link>
              ))}
              <div className="my-3 h-px bg-white/10" />
              {LINKS.map((l) => (
                <Link key={l.href} href={l.href} className="rounded-md px-3 py-2.5 text-navy-50 hover:bg-white/10">
                  {l.label}
                </Link>
              ))}
              <div className="mt-6 grid gap-2">
                <Button asChild variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white">
                  <Link href="/login">Log in</Link>
                </Button>
                <Button asChild className="bg-emerald-500 font-semibold text-navy-950 hover:bg-emerald-400">
                  <Link href="/signup">Start a transaction</Link>
                </Button>
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
