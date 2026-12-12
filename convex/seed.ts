/**
 * Seed data. Run with:  pnpm convex run seed:all
 * First admin:          pnpm convex run seed:inviteAdmin '{"email":"you@example.com"}'
 * Safe to re-run: existing rows (by key/slug) are left alone.
 */
import { v } from "convex/values";
import { activeTiers } from "./lib/fees";
import { internalMutation } from "./_generated/server";
import { createAdminInviteImpl } from "./authCore";
import { fillPlaceholderDeals } from "./lib/placeholderDeals";
import type { MutationCtx } from "./_generated/server";
import { HELP_ARTICLES, HELP_CATEGORIES, USECASE_FAQ } from "./seedContent";
import { NETWORK_PRESETS } from "./lib/networks";

const PLACEHOLDER = "SET_IN_ADMIN";

const PI = NETWORK_PRESETS.find((p) => p.id === "pi")!;
/** Es-crow's Pi deposit address (muxed M… account, so no separate memo is needed). */
const PI_DEPOSIT_ADDRESS = "MBC6NRTTQLRCABQHIR5J4R4YDJWFWRAO4ZRQIM2SVI5GSIZ2HZ42QAAAAAAEKQDO4IBL4";

type SeedAsset = {
  key: string;
  symbol: string;
  name: string;
  network: string;
  decimals: number;
  coingeckoId: string;
  addressRegex: string;
  explorerTxUrl: string;
  explorerAddressUrl: string;
  txHashRegex?: string;
  priceTickers?: { coinbase?: string; kraken?: string; okx?: string };
  receivingAddress?: string;
};

const ASSETS: SeedAsset[] = [
  { key: "USDT_TRON", symbol: "USDT", name: "Tether", network: "Tron (TRC20)", decimals: 6, coingeckoId: "tether", addressRegex: "^T[1-9A-HJ-NP-Za-km-z]{33}$", explorerTxUrl: "https://tronscan.org/#/transaction/{hash}", explorerAddressUrl: "https://tronscan.org/#/address/{address}" },
  { key: "USDT_BSC", symbol: "USDT", name: "Tether", network: "BNB Smart Chain (BEP20)", decimals: 18, coingeckoId: "tether", addressRegex: "^0x[a-fA-F0-9]{40}$", explorerTxUrl: "https://bscscan.com/tx/{hash}", explorerAddressUrl: "https://bscscan.com/address/{address}" },
  { key: "USDC_ETH", symbol: "USDC", name: "USD Coin", network: "Ethereum (ERC20)", decimals: 6, coingeckoId: "usd-coin", addressRegex: "^0x[a-fA-F0-9]{40}$", explorerTxUrl: "https://etherscan.io/tx/{hash}", explorerAddressUrl: "https://etherscan.io/address/{address}" },
  { key: "BTC", symbol: "BTC", name: "Bitcoin", network: "Bitcoin", decimals: 8, coingeckoId: "bitcoin", addressRegex: "^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$", explorerTxUrl: "https://mempool.space/tx/{hash}", explorerAddressUrl: "https://mempool.space/address/{address}" },
  { key: "ETH", symbol: "ETH", name: "Ether", network: "Ethereum", decimals: 18, coingeckoId: "ethereum", addressRegex: "^0x[a-fA-F0-9]{40}$", explorerTxUrl: "https://etherscan.io/tx/{hash}", explorerAddressUrl: "https://etherscan.io/address/{address}" },
  {
    key: "PI",
    symbol: "PI",
    name: "Pi",
    network: PI.label,
    decimals: PI.nativeDecimals,
    coingeckoId: "pi-network",
    addressRegex: PI.addressRegex,
    txHashRegex: PI.txHashRegex,
    explorerTxUrl: PI.explorerTxUrl,
    explorerAddressUrl: PI.explorerAddressUrl,
    priceTickers: { okx: "PI-USDT" },
    receivingAddress: PI_DEPOSIT_ADDRESS,
  },
];

/** Flat 5% on every deal, split equally between buyer and seller (money model v3; pctBps: 100 = 1%). */
const FEE_TIERS = [{ fromUsdCents: 0, toUsdCents: undefined, pctBps: 500, minFeeUsdCents: 0 }];

const FAQ: [string, string, string][] = [
  ["what-is-escrow", "What is escrow?", "Escrow means a neutral party holds the payment until both sides have done what they agreed. On Es-crow, the buyer pays us in crypto, the seller delivers, and our team releases the payment once the buyer accepts."],
  ["which-crypto", "Which cryptocurrencies can I pay with?", "You can pay with any asset and network listed on our Supported crypto page. Always send the exact coin on the exact network shown on your payment page."],
  ["who-releases", "Who releases the money to the seller?", "A member of the Es-crow team. No payout or refund ever happens automatically: every one is checked and sent by a person."],
  ["payout-time", "How long do payouts take after acceptance?", "Our team reviews accepted transactions during staffed hours. You'll get an email with the transaction hash when your payout is sent."],
  ["not-as-described", "What if the item is not as described?", "Don't accept the delivery. Open a dispute from your transaction page with your evidence. The funds stay locked while our team reviews both sides."],
  ["seller-never-delivers", "What happens if the seller never delivers?", "If the delivery window passes without delivery, you can cancel and the payment is refunded to the refund address you set when you agreed the terms."],
  ["wrong-coin", "What if I send the wrong coin or network?", "Payments in the wrong coin or on the wrong network aren't credited automatically and may be lost. Contact support immediately with your transaction hash."],
  ["too-much-too-little", "What if I send too much or too little?", "If you send too little, you'll be asked to top up the difference. If you send more than required, the extra is refunded to you when the deal settles."],
  ["cancel", "Can I cancel a transaction?", "Either side can cancel before payment. After payment, cancelling needs both sides to agree, and the refund is approved by our team."],
  ["network-fees", "What are network fees?", "Blockchains charge a small fee to move crypto. Payout network fees are deducted from the amount sent."],
  ["identity", "Do I need to verify my identity?", "Yes. To keep the platform safe, every user completes a one-time identity check (government ID and proof of address) reviewed by our team before trading."],
  ["prohibited", "What can't I sell on Es-crow?", "Es-crow is for digital products only: domains and websites, digital goods, online businesses and peer-to-peer crypto swaps. Anything illegal, stolen or hacked is prohibited."],
  ["other-party-real", "How do I know the other party is real?", "Every trader has passed identity verification. You can also check their profile: member since, completed deals and rating."],
  ["safe-in-escrow", "Is my crypto safe while it's in escrow?", "Your payment is held by Es-crow and is only released after the buyer accepts, or after our team decides a dispute."],
  ["change-wallet", "How do I change my payout wallet?", "Your payout address is locked into each transaction when terms are agreed. You can save new wallets for future deals in Payout wallets."],
  ["report-scam", "How do I report a scam or a fake Es-crow site?", "Contact support with the details. Never send crypto to an address you received by email or chat: only use the payment page in your dashboard."],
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
      const { receivingAddress, ...rest } = a;
      if (receivingAddress && !new RegExp(a.addressRegex).test(receivingAddress)) throw new Error(`Bad seed address for ${a.key}`);
      await ctx.db.insert("assets", {
        ...rest,
        enabled: false, // admin enables once the address is real and a live price has arrived
        receivingAddress: receivingAddress ?? PLACEHOLDER,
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

/**
 * One-off for existing deployments: add Pi Mainnet with Es-crow's deposit address, or set that
 * address on an existing PI asset still on the placeholder. Open deals waiting on the placeholder
 * get the address too. Leaves a PI asset with a different real address alone.
 *   npx convex run seed:piMainnet
 */
export const piMainnet = internalMutation({
  args: {},
  handler: async (ctx) => {
    const seed = ASSETS.find((a) => a.key === "PI")!;
    const existing = await ctx.db.query("assets").withIndex("by_key", (q) => q.eq("key", "PI")).unique();
    const now = Date.now();
    if (!existing) {
      const { receivingAddress, ...rest } = seed;
      const sortOrder = Math.max(-1, ...(await ctx.db.query("assets").collect()).map((x) => x.sortOrder)) + 1;
      await ctx.db.insert("assets", { ...rest, enabled: false, receivingAddress: receivingAddress!, memoRequired: false, minUsdCents: 2_000, maxUsdCents: 10_000_000, sortOrder, updatedAt: now });
      await ctx.db.insert("auditLog", { actorType: "system", action: "asset.create", entityType: "asset", entityId: "PI", after: { network: seed.network, receivingAddress }, reason: "Seed Pi Mainnet", at: now });
      return { created: true, addressSet: true, dealsGivenAddress: 0 };
    }
    if (existing.receivingAddress !== PLACEHOLDER) return { created: false, addressSet: false, dealsGivenAddress: 0 };
    await ctx.db.patch(existing._id, { receivingAddress: PI_DEPOSIT_ADDRESS, updatedAt: now });
    const filled = await fillPlaceholderDeals(ctx, "PI", PI_DEPOSIT_ADDRESS, existing.receivingMemo);
    await ctx.db.insert("auditLog", { actorType: "system", action: "asset.update", entityType: "asset", entityId: "PI", before: { receivingAddress: PLACEHOLDER }, after: { receivingAddress: PI_DEPOSIT_ADDRESS, dealsGivenAddress: filled }, reason: "Seed Pi Mainnet deposit address", at: now });
    return { created: false, addressSet: true, dealsGivenAddress: filled };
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

/**
 * One-off for existing deployments: publish the flat 5% schedule now, unless it's already in
 * force. Deals keep the fee set when their terms were agreed.
 *   npx convex run seed:flatFee
 */
/** Fees appear only in the Terms: unpublish fee explanations and drop "who pays the fee" wording. */
async function hideFeeContent(ctx: MutationCtx, now: number) {
  const item = (kind: "faq" | "help_article" | "help_category", slug: string) =>
    ctx.db.query("contentItems").withIndex("by_kind_slug", (q) => q.eq("kind", kind).eq("slug", slug)).first();
  for (const [kind, slug] of [["faq", "who-pays-fee"], ["help_article", "how-fees-work"]] as const) {
    const row = await item(kind, slug);
    if (row && row.status === "published") await ctx.db.patch(row._id, { status: "draft", updatedAt: now });
  }
  const cat = await item("help_category", "fees");
  if (cat && cat.body === "What Es-crow charges and who pays.") {
    await ctx.db.patch(cat._id, { title: "Network fees", body: "Blockchain network fees on payments, payouts and refunds.", updatedAt: now });
  }
  const guide = await item("help_article", "how-a-deal-works");
  const old = "the price in USD, the crypto used to pay and who pays the fee. The other side";
  if (guide?.body.includes(old)) {
    await ctx.db.patch(guide._id, { body: guide.body.replace(old, "the price in USD and the crypto used to pay. The other side"), updatedAt: now });
  }
}

export const flatFee = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    await hideFeeContent(ctx, now);
    const current = activeTiers(await ctx.db.query("feeTiers").collect(), now);
    if (current.length === 1 && current[0]!.pctBps === 500 && current[0]!.minFeeUsdCents === 0) return { changed: false };
    for (const t of FEE_TIERS) await ctx.db.insert("feeTiers", { ...t, effectiveFrom: now });
    await ctx.db.insert("auditLog", {
      actorType: "system",
      action: "fees.publish",
      entityType: "feeSchedule",
      entityId: String(now),
      before: current.map((t) => ({ fromUsdCents: t.fromUsdCents, pctBps: t.pctBps, minFeeUsdCents: t.minFeeUsdCents })),
      after: { effectiveFrom: now, bands: FEE_TIERS },
      reason: "Flat 5% fee split equally (owner decision, 2026-12-04)",
      at: now,
    });
    return { changed: true };
  },
});

/** Sentence rewrites for money model v3 (balances replace locked payout/refund addresses). */
const BALANCE_COPY: [string, string][] = [
  [
    "5. **The seller is paid.** A member of our team reviews the deal and sends the payout to the wallet the seller locked in at the start.",
    "5. **The seller is paid.** A member of our team reviews the deal and releases the payment to the seller's Es-crow balance, ready to withdraw."
  ],
  [
    "A member of our team checks the payment, the delivery record and the chat, then sends your payout. Releases are reviewed in the order they arrive.\n\nYou'll get an email and a notification with the **transaction hash** as soon as the payout is sent, so you can follow it on the blockchain.\n\n## Where does the payout go?\n\nTo the payout address you locked into this transaction when you accepted the terms. It can't be changed during the deal, which protects you if your account is ever compromised.",
    "A member of our team checks the payment, the delivery record and the chat, then releases your payment to your **Es-crow balance**. Releases are reviewed in the order they arrive.\n\n## Getting it to your wallet\n\nFrom your **Balance** page, request a withdrawal to one of your saved wallets. Our team checks each withdrawal and sends it; you'll get an email with the **transaction hash** so you can follow it on the blockchain. The network fee is deducted from the amount sent."
  ],
  [
    "Refunds go to the refund address you locked in when you accepted the terms. Network fees for sending the refund are deducted from the amount sent.",
    "Refunds go to your **Es-crow balance**. From there you can withdraw them to one of your saved wallets; the network fee is deducted from the amount sent."
  ],
  [
    "- Payouts and refunds also go out on the deal's network, so your payout or refund address must be on it too.",
    "- Withdrawals go out on your balance's network, so the wallet you withdraw to must be on that network too."
  ],
  [
    "In **Payout wallets** you can save addresses for each coin and network with a label like \"Ledger – USDT TRC20\". When you accept a deal's terms, pick a saved wallet instead of pasting an address.",
    "In **Payout wallets** you can save addresses for each coin and network with a label like \"Ledger – USDT TRC20\". When you withdraw your balance, you choose one of them."
  ],
  [
    "- Removing a saved wallet doesn't affect transactions where it's already locked in.",
    "- Removing a saved wallet doesn't affect a withdrawal that's already been requested to it."
  ]
];

/**
 * One-off for existing deployments: rewrite help articles that describe locked payout or refund
 * addresses. Only exact old sentences are replaced, so admin edits are left alone.
 *   npx convex run seed:balanceContent
 */
export const balanceContent = internalMutation({
  args: {},
  handler: async (ctx) => {
    let changed = 0;
    for (const row of await ctx.db.query("contentItems").collect()) {
      let body = row.body;
      for (const [from, to] of BALANCE_COPY) body = body.split(from).join(to);
      if (body !== row.body) {
        await ctx.db.patch(row._id, { body, updatedAt: Date.now() });
        changed++;
      }
    }
    return { changed };
  },
});

/** No account tiers any more (2026-12-04): rewrite help text that described tier limits. */
export const noTierContent = internalMutation({
  args: {},
  handler: async (ctx) => {
    const from = "Limits depend on the asset and on both accounts' tiers. Limits rise as you complete deals. Contact us for larger deals.";
    const to = "There are no account limits. Each coin has a minimum and maximum deal size, shown when you choose how the buyer pays. Contact us for deals above that.";
    let changed = 0;
    for (const row of await ctx.db.query("contentItems").collect()) {
      const body = row.body.split(from).join(to);
      if (body !== row.body) {
        await ctx.db.patch(row._id, { body, updatedAt: Date.now() });
        changed++;
      }
    }
    return { changed };
  },
});

/** Placeholders removed (2026-12-04): fix stored help text; report any other bracketed placeholder left. */
export const clearPlaceholders = internalMutation({
  args: {},
  handler: async (ctx) => {
    let changed = 0;
    const remaining: string[] = [];
    for (const row of await ctx.db.query("contentItems").collect()) {
      const body = row.body.split("Releases are reviewed [REVIEW TIME].").join("Releases are reviewed in the order they arrive.");
      if (body !== row.body) {
        await ctx.db.patch(row._id, { body, updatedAt: Date.now() });
        changed++;
      }
      for (const m of body.match(/\[[A-Z][A-Z0-9 ,/:_-]{2,}\]/g) ?? []) remaining.push(`${row.slug}: ${m}`);
    }
    return { changed, remaining };
  },
});

/** Brand renamed to "Es-crow" (2026-12-04): rewrite stored help, FAQ and banner text and the site banner. */
export const renameBrand = internalMutation({
  args: {},
  handler: async (ctx) => {
    const fix = (s: string | undefined) => (s === undefined ? undefined : s.split("EscrowShield").join("Es-crow"));
    let changed = 0;
    for (const row of await ctx.db.query("contentItems").collect()) {
      const next = { title: fix(row.title)!, body: fix(row.body)!, seoTitle: fix(row.seoTitle), seoDescription: fix(row.seoDescription) };
      if (next.title !== row.title || next.body !== row.body || next.seoTitle !== row.seoTitle || next.seoDescription !== row.seoDescription) {
        await ctx.db.patch(row._id, { ...next, updatedAt: Date.now() });
        changed++;
      }
    }
    for (const row of await ctx.db.query("settings").collect()) {
      const json = JSON.stringify(row.value);
      if (json?.includes("EscrowShield")) {
        await ctx.db.patch(row._id, { value: JSON.parse(json.split("EscrowShield").join("Es-crow")) });
        changed++;
      }
    }
    return { changed };
  },
});
