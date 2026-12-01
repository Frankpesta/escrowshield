import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Minimal, safe Markdown renderer for CMS content. Never injects HTML: it only builds
 * React elements for "## " headings, "- " bullets, "1. " steps, **bold**, `code` and
 * [links](...). External links get rel="noopener noreferrer nofollow".
 */

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*([^*]+)\*\*)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyBase}-${i++}`;
    if (m[2]) out.push(<strong key={key} className="font-semibold text-foreground">{m[2]}</strong>);
    else if (m[4]) out.push(<code key={key} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em]">{m[4]}</code>);
    else if (m[6] && m[7]) {
      const href = m[7];
      if (href.startsWith("/")) {
        out.push(<Link key={key} href={href} className="font-medium text-emerald-700 underline-offset-2 hover:underline">{m[6]}</Link>);
      } else if (/^https:\/\//.test(href)) {
        out.push(<a key={key} href={href} rel="noopener noreferrer nofollow" target="_blank" className="font-medium text-emerald-700 underline-offset-2 hover:underline">{m[6]}</a>);
      } else {
        out.push(m[6]); // drop unsafe schemes (javascript:, data:, …)
      }
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { type: "h"; level: 2 | 3; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] };

function parse(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = /^(##|###) (.+)$/.exec(line);
    const ul = /^- (.+)$/.exec(line);
    const ol = /^\d+\. (.+)$/.exec(line);
    if (!line.trim()) {
      flush();
    } else if (h) {
      flush();
      blocks.push({ type: "h", level: h[1] === "##" ? 2 : 3, text: h[2]! });
    } else if (ul) {
      flush();
      const prev = blocks.at(-1);
      if (prev?.type === "ul") prev.items.push(ul[1]!);
      else blocks.push({ type: "ul", items: [ul[1]!] });
    } else if (ol) {
      flush();
      const prev = blocks.at(-1);
      if (prev?.type === "ol") prev.items.push(ol[1]!);
      else blocks.push({ type: "ol", items: [ol[1]!] });
    } else {
      para.push(line.trim());
    }
  }
  flush();
  return blocks;
}

export function Markdown({ source, compact, className }: { source: string; compact?: boolean; className?: string }) {
  const blocks = parse(source);
  return (
    <div className={cn(compact ? "space-y-3" : "space-y-5", "leading-relaxed", className)}>
      {blocks.map((b, i) => {
        const k = `b${i}`;
        switch (b.type) {
          case "h":
            return b.level === 2 ? (
              <h2 key={k} className="pt-4 font-heading text-xl font-bold text-navy-900">{inline(b.text, k)}</h2>
            ) : (
              <h3 key={k} className="pt-2 font-heading text-lg font-semibold text-navy-900">{inline(b.text, k)}</h3>
            );
          case "ul":
            return (
              <ul key={k} className="list-disc space-y-1.5 pl-5 marker:text-emerald-600">
                {b.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}
              </ul>
            );
          case "ol":
            return (
              <ol key={k} className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-emerald-700">
                {b.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}
              </ol>
            );
          default:
            return <p key={k}>{inline(b.text, k)}</p>;
        }
      })}
    </div>
  );
}

