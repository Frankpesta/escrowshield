# EscrowShield — Implementation Plan (v2, revised after Q&A)

Source spec: `docs/` 01–16. **This plan overrides the spec where they differ** (see §1).
Status: **DRAFT v2 — awaiting final approval.**

---

## 1. Decisions that override the spec

| Area | Spec said | Now |
|---|---|---|
| What can be sold | Anything legal | **Digital only, enforced in the product.** Categories: **Domains & websites, Digital goods, Online businesses, Crypto (P2P swap).** No shipping, carriers, tracking or in-person delivery. |
| Custody | Third-party custody provider, per-deal deposit addresses, webhooks, payout worker | **No keys and no blockchain integration in the system.** The admin sets **one receiving address per asset/network**. The buyer pays it and clicks **"I've paid"** with the tx hash. An **admin checks the explorer and confirms** the amount received. |
| Payouts / refunds | Automatic broadcast after approval | The **admin sends the crypto manually** from the company wallet, then **marks it paid** with the tx hash. No on-chain check. |
| Pricing | Priced in crypto, no conversion | **Priced in USD.** The crypto amount comes from the **live exchange rate (Coinbase, Kraken fallback; no API key)**, as a **15-minute quote** that refreshes until the buyer pays. The seller receives **the crypto actually received**, minus fees. Later price moves are not the platform's risk. |
| Inspection | 1–30 day timer, then auto-accept to the queue | **No inspection period.** After the seller delivers, **only the buyer's Accept** (or an admin decision) moves the deal to the release queue. A silent buyer is shown to admins as "awaiting buyer". |
| KYC | None | **Manual KYC is required** before creating or accepting a deal, paying or being paid. Users upload **government ID (front/back) and proof of address** and enter their personal details. An admin approves or rejects with a reason. |
| Admin protection | No 2FA (open decision) | **No 2FA. Risk accepted.** Remaining safeguards: optional IP allowlist, 8-hour admin sessions, new-IP login alerts, audit log. The system holds no keys, so a compromised admin cannot move funds through it. |
| Milestones, Telegram, blog | In scope | **Removed from v1.** |
| AML screening API, reconciliation, treasury/gas, sweeps, `/status` per chain | In scope | **Removed** (there is no chain integration). The risk module keeps manual flags and an address watchlist. |
| Stack / repo | — | **Single Next.js + Convex app, pnpm, git.** |
| Design | 4 canvas designs | Not available. **Tokens are derived from the docs:** navy bands, emerald actions, Space Grotesk / Inter / JetBrains Mono. |

Kept as specified: custom auth (§16, no 2FA), the two-party model, fee tiers and who pays the fee, admin approval of every release/refund, disputes with release/refund/split, chat, payout wallets, account tiers (now granted after KYC), in-app and email notifications, CMS, support, audit log, SEO public site.

---

## 2. Revised transaction lifecycle

```
draft → pending_acceptance ⇄ negotiating → awaiting_payment → payment_submitted → funded → delivered → accepted → completed
                                                   │                  │              │          │          │
                                                   └→ expired         ├→ underpaid ──┘          └──────────┴→ disputed
                                                   └→ cancelled       └→ awaiting_payment (admin: payment not found)
any of funded / delivered / accepted / disputed ⇄ on_hold (admin)
funded/delivered/disputed/underpaid → refunded (admin marks refund sent)
disputed → completed (release or split, admin marks paid)
```

| Status | Meaning | Next actor |
|---|---|---|
| `draft` | Saved, not sent | Creator |
| `pending_acceptance` / `negotiating` | Terms being agreed (versioned counter-offers) | Other party |
| `awaiting_payment` | Terms locked; buyer sees the receiving address and a live 15-minute quote | Buyer |
| `payment_submitted` | Buyer clicked "I've paid" with a tx hash; quote frozen | Admin (verify) |
| `underpaid` | Admin confirmed less than the quoted amount; buyer tops up or admin refunds | Buyer / Admin |
| `funded` | Admin confirmed the full payment (records the amount received) | Seller |
| `delivered` | Seller uploaded proof (files, domain push, credentials, or crypto-sent tx hash for swaps) | Buyer |
| `accepted` | Buyer accepted; in the release queue | Admin |
| `disputed` | Either party opened a dispute after funding and before completion | Admin |
| `on_hold` | Admin hold (stores `statusBeforeHold`) | Admin |
| `completed` / `refunded` | Admin marked the payout / refund as sent (tx hash recorded) | — |
| `cancelled` / `expired` | Before payment / payment window or invite timed out | — |

**Rules:**
- **Payment window:** 72 h (admin setting).
- **Quote:** 15 minutes, refreshed live on the payment page. It freezes when the buyer clicks "I've paid".
- **Late payment:** if the buyer paid after their quote expired, the admin enters the actual amount received. The deal funds if it covers the amount due at the frozen quote; otherwise it becomes `underpaid`.
- **Overpayment:** the excess is flagged and refunded with settlement.
- **Seller delivery window:** default 7 days. After it, the buyer can cancel, which puts a refund in the admin queue.
- **P2P crypto swap:**
  - the seller sends coin A directly to the buyer's wallet (entered in the terms) and submits the tx hash as delivery proof;
  - the buyer accepts once it arrives;
  - the buyer's payment (coin B) was held in escrow the whole time.

---

## 3. Architecture & repo layout

```
escrowshield/
  docs/                              spec 01–16 + this plan
  src/app/
    (marketing)/   (auth)/   app/   admin/   api/auth/*
  src/components/  ui (shadcn) · marketing · app · admin · shared (StatusPill, Amount, Address, Countdown, QuoteTimer)
  src/content/usecases/              domains · digital-goods · online-businesses · crypto-swap
  src/emails/                        React Email templates
  src/lib/                           money.ts (BigInt), status map, formatters
  convex/
    schema.ts  http.ts  crons.ts
    lib/       auth guards · transitions table · money · audit · rate limits
    auth/ users/ kyc/ transactions/ invites/ deliveries/ messages/ disputes/ wallets/
    files/ notifications/ fees/ assets/ prices/ content/ support/ admin/
  tests/  unit · convex · e2e
```

**Core rules:**
- One typed **transition table**; `applyTransition` is the only code that writes `status`; the UI reads the same table to show actions.
- **Amounts** are integer base-unit strings handled with BigInt. USD values are integer cents.
- **Fund movements need an admin:** only admin functions can set `funded`, `completed` or `refunded`. Each requires a recorded tx hash and amount, and each is written to the **append-only audit log**.
- A simple **holdings ledger** records funds received and paid out per asset, so admins can see how much the company wallet should hold. It is a report, not on-chain reconciliation.
- **KYC gate:** the `requireVerifiedUser` guard is applied to every deal and wallet function and to `/app` screens other than Overview/KYC/Settings/Help.
- **KYC files** live in private Convex storage, are visible only to admins, and have EXIF stripped. Retention and deletion follow the privacy policy.

**Key data changes vs §8:**
- **Added:** `kycSubmissions` (personal details, `idFrontId`, `idBackId`, `proofOfAddressId`, status pending/approved/rejected, reviewer, reason); `users.kycStatus`; `assets.receivingAddress` (+memo); `prices` (price cache); and on transactions `priceUsd`, `quote{rate, cryptoAmount, expiresAt}`, `paymentTxHash`, `amountReceived`, `payoutTxHash`, `refundTxHash`, `statusBeforeHold`, `swapDetails`.
- **Removed:** `milestones`, `webhookEvents`, `deposits` (replaced by payment confirmations on the transaction), `payouts` (replaced by tx-hash fields plus the audit log), the provider-related fields, and `telegramChatId`.
- `approvalRequests` is simplified to admin settlement actions (release, refund, split), each with amount, destination (from the locked address) and tx hash.

---

## 4. Build phases

### M1 — Foundation
- **Project setup:** git and pnpm; Next.js + TypeScript + Tailwind + shadcn/ui + Framer Motion; Convex.
- **Tooling:** ESLint, Vitest, convex-test, Playwright, CI.
- **Design system:** design tokens and fonts; layout shells for public, `/app` and `/admin`.
- **Data:** full revised schema and seed data (assets with placeholder receiving addresses, fee tiers, settings, FAQ, first admin).
- **Custom auth (§16, no 2FA):**
  - signup, email verification code, login/logout, forgot/reset, change password/email;
  - user and admin sessions, JWT + JWKS, lockout/throttling, Turnstile;
  - HIBP check, admin invite and login, middleware.
- *Done when:* the shells render, the §16 auth tests pass, and the schema deploys.

### M2 — Public website
- **Routes:** all §4 routes except blog, `/status` per chain, and the 4 physical use-case pages.
- **Use-case pages:** 4 pages (domains, digital goods, online businesses, crypto swap) from one template.
- **Copy:** rewritten from §12 to reflect KYC, USD pricing and digital-only.
- **Widgets:** fee calculator (USD amount → live crypto estimate), start-transaction widget.
- **Content:** help centre with search, FAQ, contact → support tickets, legal pages with `[COUNSEL]` placeholders.
- **SEO:** metadata, JSON-LD, sitemap and OG images.
- *Done when:* Lighthouse 95+ on key pages, responsive at 360/768/1440.

### M3 — KYC & prices
- **User KYC flow:** personal details, ID front/back and proof of address uploads, status screen, resubmission after rejection.
- **Admin KYC review module:** queue, document viewer, approve/reject with reason, audit.
- **KYC gate** across `/app`.
- **Prices:** keyless price cron (60 s; Coinbase → Kraken) and a quote service.
- *Done when:* an unverified user is blocked from every deal function (tested), and the admin approve flow unlocks the account.

### M4 — Transactions core
- **Agreeing terms:**
  - wizard: role, item and category, USD price + asset/network, fee payer, delivery window, swap details, counterparty, review — with autosave;
  - invites by email/link;
  - negotiation with terms versions and a diff;
  - address locking.
- **Paying and delivering:**
  - payment page: receiving address + QR, live 15-minute quote countdown, network warning, "I've paid" + tx hash;
  - delivery proof upload.
- **After delivery:**
  - buyer Accept / Dispute;
  - chat with attachments;
  - timers and reminders.
- **Screens:**
  - activity timeline;
  - transactions list (tabs, filters, CSV);
  - Overview screen;
  - public profile.
- *Done when:* a deal runs end to end to `accepted`, with Playwright coverage.

### M5 — Admin money flow
- **Admin queues:**
  - **payment confirmation queue:** verify the hash on the explorer, enter the amount received → funded / underpaid / not found;
  - **release/refund queue:** shows the locked destination; admin marks paid with tx hash → completed / refunded;
  - split settlements; holds.
- **Admin records:**
  - transactions module with internal notes;
  - audit log + CSV export;
  - holdings report;
  - kill switch (pause new deals / maintenance mode).
- *Done when:* release, refund, split, underpay → top-up and overpay all work; marking paid twice is impossible; the audit log has every action.

### M6 — Disputes, wallets, risk & tiers
- **Disputes:** the user flow (evidence, responses) and the admin workspace (request info with a deadline, decision → settlement).
- **Wallets:** saved payout wallets with per-chain address format validation.
- **Risk rules:** shared IP or address between buyer and seller, new account with a large deal, repeated cancellations, watchlist.
- **Tiers:** account tiers and limits in USD (tier 1 granted on KYC approval).
- *Done when:* every edge case in the revised lifecycle has a passing test.

### M7 — Notifications, admin completeness, polish
- **Notifications:** email catalogue (minus Telegram, plus KYC approved/rejected and payment confirmed/not found), in-app feed, admin alerts and daily digest.
- **Remaining admin modules:** users, assets (enable/disable, receiving address, min/max), fees, settings, CMS (Tiptap, sanitised), support tickets, admin team, reports.
- **User-facing extras:** receipts (PDF), in-app help, settings screens.
- **Polish:** empty/loading/error states, motion pass.

### M8 — Hardening & launch
- Security review (access control, files, XSS in chat/CMS, rate limits), load test, runbooks, legal pages from counsel, penetration test, then the launch checklist.

---

## 5. Testing
- **Vitest:** money maths, quotes, fees, the full transition table, address validators, tier limits.
- **convex-test:** auth, KYC and admin guards on every function; settlement can't run twice; audit entries.
- **Playwright:** happy path, crypto swap, dispute → split, underpay → top-up, expiry, cancel, KYC reject → resubmit, access control.

## 6. Risks to keep visible
1. **Manual confirmations scale with volume.** Every payment and payout needs an admin. A tx-hash auto-check through explorer APIs could be added later without changing the flow.
2. **No admin 2FA (accepted).** A compromised admin could falsely mark deals funded or paid. They cannot move funds, but they could mislead users. The audit log and new-IP alerts are the safeguards.
3. **KYC documents are sensitive personal data:** they need secure storage, access logging, a retention policy and NDPA/GDPR wording in the privacy policy.
4. **USD pricing with a 15-minute quote:** a buyer who pays late at a worse rate will underpay, so the handling is defined above and the UI warns clearly.
5. **Regulation:** holding customer crypto still needs legal review in your jurisdiction.
