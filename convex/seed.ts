/**
 * Seed data. Run with:  pnpm convex run seed:all
 * First admin:          pnpm convex run seed:inviteAdmin '{"email":"you@example.com"}'
 * Safe to re-run: existing rows (by key/slug) are left alone.
 */
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { createAdminInviteImpl } from "./authCore";
import type { MutationCtx } from "./_generated/server";
import { HELP_ARTICLES, HELP_CATEGORIES, USECASE_FAQ } from "./seedContent";

const PLACEHOLDER = "SET_IN_ADMIN";

const ASSETS = [
  { key: "USDT_TRON", symbol: "USDT", name: "Tether", network: "Tron (TRC20)", decimals: 6, coingeckoId: "tether", addressRegex: "^T[1-9A-HJ-NP-Za-km-z]{33}$", explorerTxUrl: "https://tronscan.org/#/transaction/{hash}", explorerAddressUrl: "https://tronscan.org/#/address/{address}" },
  { key: "USDT_BSC", symbol: "USDT", name: "Tether", network: "BNB Smart Chain (BEP20)", decimals: 18, coingeckoId: "tether", addressRegex: "^0x[a-fA-F0-9]{40}$", explorerTxUrl: "https://bscscan.com/tx/{hash}", explorerAddressUrl: "https://bscscan.com/address/{address}" },
  { key: "USDC_ETH", symbol: "USDC", name: "USD Coin", network: "Ethereum (ERC20)", decimals: 6, coingeckoId: "usd-coin", addressRegex: "^0x[a-fA-F0-9]{40}$", explorerTxUrl: "https://etherscan.io/tx/{hash}", explorerAddressUrl: "https://etherscan.io/address/{address}" },
  { key: "BTC", symbol: "BTC", name: "Bitcoin", network: "Bitcoin", decimals: 8, coingeckoId: "bitcoin", addressRegex: "^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$", explorerTxUrl: "https://mempool.space/tx/{hash}", explorerAddressUrl: "https://mempool.space/address/{address}" },
  { key: "ETH", symbol: "ETH", name: "Ether", network: "Ethereum", decimals: 18, coingeckoId: "ethereum", addressRegex: "^0x[a-fA-F0-9]{40}$", explorerTxUrl: "https://etherscan.io/tx/{hash}", explorerAddressUrl: "https://etherscan.io/address/{address}" },
];

/** Placeholder fee tiers until §15 is decided (pctBps: 100 = 1%). */
const FEE_TIERS = [
  { fromUsdCents: 0, toUsdCents: 500_000, pctBps: 325, minFeeUsdCents: 1_000 },
  { fromUsdCents: 500_000, toUsdCents: 5_000_000, pctBps: 250, minFeeUsdCents: 1_000 },
  { fromUsdCents: 5_000_000, toUsdCents: undefined, pctBps: 150, minFeeUsdCents: 1_000 },
];

const FAQ: [string, string, string][] = [
  ["what-is-escrow", "What is escrow?", "Escrow means a neutral party holds the payment until both sides have done what they agreed. On EscrowShield, the buyer pays us in crypto, the seller delivers, and our team releases the payment once the buyer accepts."],
  ["which-crypto", "Which cryptocurrencies can I pay with?", "You can pay with any asset and network listed on our Supported crypto page. Always send the exact coin on the exact network shown on your payment page."],
  ["who-releases", "Who releases the money to the seller?", "A member of the EscrowShield team. No payout or refund ever happens automatically: every one is checked and sent by a person."],
  ["payout-time", "How long do payouts take after acceptance?", "Our team reviews accepted transactions during staffed hours. You'll get an email with the transaction hash when your payout is sent."],
  ["not-as-described", "What if the item is not as described?", "Don't accept the delivery. Open a dispute from your transaction page with your evidence. The funds stay locked while our team reviews both sides."],
  ["seller-never-delivers", "What happens if the seller never delivers?", "If the delivery window passes without delivery, you can cancel and the payment is refunded to the refund address you set when you agreed the terms."],
  ["wrong-coin", "What if I send the wrong coin or network?", "Payments in the wrong coin or on the wrong network aren't credited automatically and may be lost. Contact support immediately with your transaction hash."],
  ["too-much-too-little", "What if I send too much or too little?", "If you send too little, you'll be asked to top up the difference. If you send more than required, the extra is refunded to you when the deal settles."],
  ["cancel", "Can I cancel a transaction?", "Either side can cancel before payment. After payment, cancelling needs both sides to agree, and the refund is approved by our team."],
  ["who-pays-fee", "Who pays the fee?", "You decide when you set up the deal: the buyer, the seller, or half each."],
  ["network-fees", "What are network fees?", "Blockchains charge a small fee to move crypto. Payout network fees are deducted from the amount sent."],
  ["identity", "Do I need to verify my identity?", "Yes. To keep the platform safe, every user completes a one-time identity check (government ID and proof of address) reviewed by our team before trading."],
  ["prohibited", "What can't I sell on EscrowShield?", "EscrowShield is for digital products only: domains and websites, digital goods, online businesses and peer-to-peer crypto swaps. Anything illegal, stolen or hacked is prohibited."],
  ["other-party-real", "How do I know the other party is real?", "Every trader has passed identity verification. You can also check their profile: member since, completed deals and rating."],
  ["safe-in-escrow", "Is my crypto safe while it's in escrow?", "Your payment is held by EscrowShield and is only released after the buyer accepts, or after our team decides a dispute."],
  ["change-wallet", "How do I change my payout wallet?", "Your payout address is locked into each transaction when terms are agreed. You can save new wallets for future deals in Payout wallets."],
  ["report-scam", "How do I report a scam or a fake EscrowShield site?", "Contact support with the details. Never send crypto to an address you received by email or chat: only use the payment page in your dashboard."],
];

export const all = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    let assets = 0;
    for (const [i, a] of ASSETS.entries()) {
      const exists = await ctx.db
        .query("assets")
        .withIndex("by_key", (q) => q.eq("key", a.key))
        .unique();
      if (exists) continue;
      await ctx.db.insert("assets", {
        ...a,
        enabled: false, // admin enables after setting a real receiving address
        receivingAddress: PLACEHOLDER,
        memoRequired: false,
        minUsdCents: 2_000,
        maxUsdCents: 10_000_000,
        sortOrder: i,
        updatedAt: now,
      });
      assets++;
    }

    const tiers = await ctx.db.query("feeTiers").take(1);
    if (tiers.length === 0) {
      for (const t of FEE_TIERS) await ctx.db.insert("feeTiers", { ...t, effectiveFrom: 0 });
    }

    let faqs = 0;
    for (const [i, [slug, title, body]] of FAQ.entries()) {
      const exists = await ctx.db
        .query("contentItems")
        .withIndex("by_kind_slug", (q) => q.eq("kind", "faq").eq("slug", slug))
        .unique();
      if (exists) continue;
      await ctx.db.insert("contentItems", {
        kind: "faq",
        slug,
        title,
        body,
        status: "published",
        order: i,
        helpfulYes: 0,
        helpfulNo: 0,
        publishedAt: now,
        updatedAt: now,
      });
      faqs++;
    }
    let help = 0;
    for (const [i, c] of HELP_CATEGORIES.entries()) help += await upsertContent(ctx, { kind: "help_category", slug: c.slug, title: c.title, body: c.body, order: i });
    for (const [i, a] of HELP_ARTICLES.entries()) {
      help += await upsertContent(ctx, { kind: "help_article", slug: a.slug, title: a.title, body: a.body, category: a.category, seoDescription: a.seoDescription, order: i });
    }
    for (const [i, f] of USECASE_FAQ.entries()) {
      help += await upsertContent(ctx, { kind: "usecase_faq", slug: f.slug, title: f.title, body: f.body, category: f.category, order: i });
    }
    return { assets, faqs, help, feeTiers: tiers.length === 0 ? FEE_TIERS.length : 0 };
  },
});

/** Bootstrap the first super admin: emails (or, in dev, logs) an invite link. */
export const inviteAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }): Promise<{ url: string }> => {
    return await createAdminInviteImpl(ctx, email.trim().toLowerCase());
  },
});

/** Insert a published content item unless one with the same kind+slug exists. Returns 1 if inserted. */
async function upsertContent(
  ctx: MutationCtx,
  item: {
    kind: "help_category" | "help_article" | "usecase_faq";
    slug: string;
    title: string;
    body: string;
    order: number;
    category?: string;
    seoDescription?: string;
  },
) {
  const exists = await ctx.db
    .query("contentItems")
    .withIndex("by_kind_slug", (q) => q.eq("kind", item.kind).eq("slug", item.slug))
    .unique();
  if (exists) return 0;
  const now = Date.now();
  await ctx.db.insert("contentItems", {
    ...item,
    status: "published",
    helpfulYes: 0,
    helpfulNo: 0,
    publishedAt: now,
    updatedAt: now,
  });
  return 1;
}
