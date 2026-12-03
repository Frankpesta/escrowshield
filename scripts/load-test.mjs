#!/usr/bin/env node
/**
 * EscrowShield load test (plan M8). Drives what anonymous visitors hit hardest: public pages
 * on the Next.js site and the public Convex queries behind the fee calculator, prices and help
 * search. Signed-in flows are rate limited by design and are covered by the convex-test suite.
 *
 * Usage (run against STAGING, never production without agreement):
 *   node scripts/load-test.mjs --site https://staging.example.com --convex https://xxx.convex.cloud \
 *     --concurrency 50 --duration 60
 *
 * Options:
 *   --site <url>         Next.js site origin (default http://localhost:3000)
 *   --convex <url>       Convex deployment URL (default NEXT_PUBLIC_CONVEX_URL)
 *   --concurrency <n>    Parallel virtual users (default 20)
 *   --duration <s>       Seconds to run (default 30)
 *   --i-know-this-is-production   Required if the site URL doesn't look like localhost/staging
 *
 * Pass criteria (see docs/ops/launch-checklist.md): page p95 < 800 ms, query p95 < 300 ms,
 * error rate < 0.5 %.
 */
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "true"]);
    return acc;
  }, []),
);
const site = (args.site ?? "http://localhost:3000").replace(/\/$/, "");
const convexUrl = args.convex ?? process.env.NEXT_PUBLIC_CONVEX_URL;
const concurrency = Number(args.concurrency ?? 20);
const durationMs = Number(args.duration ?? 30) * 1000;

if (!convexUrl) {
  console.error("Set --convex or NEXT_PUBLIC_CONVEX_URL.");
  process.exit(1);
}
const looksSafe = /localhost|127\.0\.0\.1|staging|preview|\.test\b|dev\./i.test(site);
if (!looksSafe && args["i-know-this-is-production"] !== "true") {
  console.error(`Refusing to load-test ${site}: it doesn't look like a staging host. Add --i-know-this-is-production if this is agreed.`);
  process.exit(1);
}

const PAGES = ["/", "/fees", "/how-it-works", "/faq", "/help", "/supported-crypto", "/security", "/escrow/domains"];
const SEARCHES = ["network", "refund", "payout", "dispute", "fees", "verify"];
const client = new ConvexHttpClient(convexUrl);

const results = new Map(); // name -> { ms: number[], errors: number }
function record(name, ms, ok) {
  const r = results.get(name) ?? { ms: [], errors: 0 };
  r.ms.push(ms);
  if (!ok) r.errors++;
  results.set(name, r);
}

async function timed(name, fn) {
  const t0 = performance.now();
  try {
    await fn();
    record(name, performance.now() - t0, true);
  } catch {
    record(name, performance.now() - t0, false);
  }
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** One virtual user: a page view, then calculator and search queries, with think time. */
async function user(deadline) {
  while (Date.now() < deadline) {
    const path = pick(PAGES);
    await timed(`page ${path}`, async () => {
      const res = await fetch(site + path, { headers: { "User-Agent": "escrowshield-load-test" } });
      await res.arrayBuffer();
      if (!res.ok) throw new Error(String(res.status));
    });
    await timed("query fees.quote", () => client.query(anyApi.fees.quote, { priceUsdCents: 1000 + Math.floor(Math.random() * 5_000_000), feePayer: pick(["buyer", "seller", "split"]) }));
    await timed("query prices.list", () => client.query(anyApi.prices.list, {}));
    await timed("query assets.listEnabled", () => client.query(anyApi.assets.listEnabled, {}));
    await timed("query content.searchHelp", () => client.query(anyApi.content.searchHelp, { q: pick(SEARCHES) }));
    await new Promise((r) => setTimeout(r, 200 + Math.random() * 800));
  }
}

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;

console.log(`Load test: ${concurrency} users for ${durationMs / 1000}s against ${site} and ${convexUrl}`);
const deadline = Date.now() + durationMs;
await Promise.all(Array.from({ length: concurrency }, () => user(deadline)));

let total = 0;
let errors = 0;
const rows = [...results.entries()].sort().map(([name, r]) => {
  const s = [...r.ms].sort((a, b) => a - b);
  total += s.length;
  errors += r.errors;
  return { name, count: s.length, errors: r.errors, p50: Math.round(pct(s, 50)), p95: Math.round(pct(s, 95)), p99: Math.round(pct(s, 99)) };
});
console.table(rows);

const pageP95 = Math.max(0, ...rows.filter((r) => r.name.startsWith("page")).map((r) => r.p95));
const queryP95 = Math.max(0, ...rows.filter((r) => r.name.startsWith("query")).map((r) => r.p95));
const errorRate = total ? errors / total : 0;
const pass = pageP95 < 800 && queryP95 < 300 && errorRate < 0.005;
console.log(`Worst page p95 ${pageP95} ms · worst query p95 ${queryP95} ms · error rate ${(errorRate * 100).toFixed(2)}% → ${pass ? "PASS" : "FAIL"}`);
process.exit(pass ? 0 : 1);
