import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { USE_CASES } from "./use-cases";

const COLUMNS = [
  { title: "Escrow services", links: USE_CASES.map((u) => ({ href: `/escrow/${u.slug}`, label: u.name })).concat([{ href: "/buyers", label: "For buyers" }, { href: "/sellers", label: "For sellers" }]) },
  {
    title: "Support",
    links: [
      { href: "/help", label: "Help centre" },
      { href: "/faq", label: "FAQ" },
      { href: "/disputes", label: "How disputes work" },
      { href: "/fraud-prevention", label: "Fraud prevention" },
      { href: "/contact", label: "Contact us" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/how-it-works", label: "How it works" },
      { href: "/fees", label: "Fees" },
      { href: "/security", label: "Security" },
      { href: "/supported-crypto", label: "Supported crypto" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/legal/terms", label: "Terms of service" },
      { href: "/legal/escrow-instructions", label: "Escrow instructions" },
      { href: "/legal/privacy", label: "Privacy policy" },
      { href: "/legal/aml", label: "AML & acceptable use" },
      { href: "/legal/prohibited-items", label: "Prohibited items" },
      { href: "/legal/cookies", label: "Cookie policy" },
    ],
  },
];

const YEAR = new Date().getFullYear();

export function SiteFooter() {
  return (
    <footer className="bg-navy-950 text-navy-200">
      <div className="mx-auto max-w-7xl px-5 py-16 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_repeat(4,1fr)]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm text-navy-300">
              Escrow for digital deals paid in crypto. Every payout is reviewed and approved by a real person.
            </p>
          </div>
          {COLUMNS.map((c) => (
            <div key={c.title}>
              <h2 className="font-heading text-sm font-semibold text-white">{c.title}</h2>
              <ul className="mt-4 space-y-2.5 text-sm">
                {c.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="hover:text-white">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-14 flex flex-col gap-3 border-t border-white/10 pt-6 text-xs text-navy-400 sm:flex-row sm:justify-between">
          <p>© {YEAR} [COMPANY LEGAL NAME]. [REGISTERED ADDRESS, JURISDICTION].</p>
          <p>EscrowShield never asks you to pay outside your transaction page.</p>
        </div>
      </div>
    </footer>
  );
}
