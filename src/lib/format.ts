/** Shared display formatters (UI only — never used for settlement). */

/** "Tron (TRC20)" → "TRC20", "Ethereum" → "Ethereum". */
export function networkShort(network: string): string {
  return network.match(/\(([^)]+)\)/)?.[1] ?? network;
}

export function formatUsdCents(cents: number, opts: { whole?: boolean } = {}): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: opts.whole ? 0 : 2,
    maximumFractionDigits: opts.whole ? 0 : 2,
  }).format(cents / 100);
}

export function formatPct(bps: number): string {
  return `${(bps / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
}

/** Middle-truncate addresses and hashes: 0x12ab…89cd */
export function truncateMiddle(value: string, head = 6, tail = 4): string {
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`;
}
