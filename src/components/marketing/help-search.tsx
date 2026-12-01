"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { useQuery } from "convex/react";
import { FileText, HelpCircle, Loader2, Search } from "lucide-react";
import { api } from "../../../convex/_generated/api";

/** Help-centre search across articles and FAQ (Convex full-text search). */
export function HelpSearch({ autoFocus }: { autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const term = useDeferredValue(q.trim());
  const results = useQuery(api.content.searchHelp, term.length >= 2 ? { q: term } : "skip");
  const loading = term.length >= 2 && results === undefined;

  return (
    <div className="relative mx-auto w-full max-w-2xl">
      <label htmlFor="help-q" className="sr-only">
        Search the help centre
      </label>
      <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
      <input
        id="help-q"
        type="search"
        autoFocus={autoFocus}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search: payment, dispute, network, verification…"
        className="h-14 w-full rounded-2xl border border-white/20 bg-white pr-12 pl-12 text-base text-navy-900 shadow-xl shadow-navy-950/20 outline-none focus:ring-4 focus:ring-emerald-400/30"
        role="combobox"
        aria-expanded={!!results?.length}
        aria-controls="help-results"
        autoComplete="off"
      />
      {loading && <Loader2 className="absolute top-1/2 right-4 size-5 -translate-y-1/2 animate-spin text-muted-foreground" />}
      {term.length >= 2 && results && (
        <div id="help-results" role="listbox" className="absolute inset-x-0 top-full z-20 mt-2 max-h-[60vh] overflow-y-auto rounded-2xl border bg-white p-2 text-left shadow-2xl">
          {results.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              No results for &ldquo;{term}&rdquo;.{" "}
              <Link href="/contact" className="font-medium text-emerald-700 hover:underline">
                Contact support
              </Link>
            </p>
          ) : (
            results.map((r) => (
              <Link
                key={`${r.kind}-${r.slug}`}
                role="option"
                aria-selected={false}
                href={r.kind === "faq" ? `/faq#${r.slug}` : `/help/${r.category}/${r.slug}`}
                className="flex gap-3 rounded-xl p-3 hover:bg-surface"
              >
                {r.kind === "faq" ? (
                  <HelpCircle className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                ) : (
                  <FileText className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                )}
                <span>
                  <span className="block font-medium text-navy-900">{r.title}</span>
                  <span className="line-clamp-1 text-sm text-muted-foreground">{r.snippet}</span>
                </span>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}
