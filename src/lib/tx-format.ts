import { CATEGORY_LABELS } from "../../convex/lib/txRules";

export const categoryLabel = (c: keyof typeof CATEGORY_LABELS) => CATEGORY_LABELS[c];

export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const fmtDateTime = (ms: number) =>
  new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** "USDT_TRON" → "USDT · TRC20" without needing the asset row. */
export function assetShort(key: string): string {
  const [sym, net] = key.split("_");
  const nets: Record<string, string> = { TRON: "TRC20", BSC: "BEP20", ETH: "ERC20" };
  return net ? `${sym} · ${nets[net] ?? net}` : (sym ?? key);
}

export const FEE_PAYER_LABEL = { buyer: "Buyer pays", seller: "Seller pays", split: "Split 50/50" } as const;
