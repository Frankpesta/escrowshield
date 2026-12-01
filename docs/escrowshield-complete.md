# EscrowShield — Product & Build Documentation

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

EscrowShield is a custodial crypto escrow platform: buyers and sellers trade anything legal, payment is in admin-enabled crypto only, and every payout or refund is approved manually by an admin. No KYC, no brokers, no smart contracts, custom authentication (no Clerk, no 2FA).

## Design guidance

| Canvas screen | Use it as the reference for |
| --- | --- |
| Landing page | Public site look and feel: navy hero bands, emerald actions, Space Grotesk headings, Inter body, JetBrains Mono for addresses — applied to all 40+ public routes in 04 |
| User dashboard | Layout shell for every `/app` screen in 05 (11 screens) |
| Transaction detail | Pattern for all status-driven transaction views in 05 |
| Admin dashboard | Layout shell for all 16 admin modules in 06 |

Note: the designs still show a KYC badge, a Verification menu item and "KYC reviews"; these are removed per 15-open-decisions.

## Documents

1. [1. Overview](01-overview.md)
2. [2. Product requirements](02-product-requirements.md)
3. [3. Transaction lifecycle](03-transaction-lifecycle.md)
4. [4. Public website](04-public-website.md)
5. [5. User dashboard](05-user-dashboard.md)
6. [6. Admin console](06-admin-console.md)
7. [7. Technical architecture](07-technical-architecture.md)
8. [8. Data model](08-data-model.md)
9. [9. Backend functions, jobs and integrations](09-backend-functions-and-integrations.md)
10. [10. Security, risk and AML controls](10-security-risk-aml.md)
11. [11. Notifications and emails](11-notifications-and-emails.md)
12. [12. Website copy deck](12-website-copy-deck.md)
13. [13. Legal and policy pages](13-legal-and-policy-pages.md)
14. [14. Build plan, QA and acceptance](14-build-plan-qa-acceptance.md)
15. [15. Open decisions](15-open-decisions.md)
16. [16. Authentication (custom)](16-authentication.md)


---

# EscrowShield — 1. Overview

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

EscrowShield is a custodial escrow platform. People can buy and sell any legal item or service, and every payment is made in crypto. The platform holds the buyer's crypto until the seller delivers. Every payout or refund is then approved by hand by an EscrowShield admin. This document is the full specification for building it. The canvas designs are a visual guide only; the build covers every page described here, not just the four designed screens.

## Fixed scope decisions

| Decision | What it means for the build |
| --- | --- |
| Crypto is the only payment method | Buyers pay in an asset and network the admin has enabled (e.g. USDT TRC20, USDC ERC20, BTC). Prices are set in that asset, so the platform does no currency conversion. |
| Anything legal can be sold | Goods, vehicles, domains and websites, digital goods, services and milestone work. A list of prohibited items is enforced by the terms and by admin review. |
| Custodial, no smart contracts | Funds sit in platform-controlled wallets through a custody/wallet provider. No on-chain escrow contracts are written or deployed. |
| Admins approve every movement of funds | Releases, refunds, split settlements and recoveries all need an admin action. The system never sends funds on its own. One admin approval per payout, within that admin's limit. |
| No KYC | Accounts need only a verified email and a password; no identity documents and no 2FA. Risk is managed with limits, scores based on account history, on-chain screening of incoming funds, and admin holds (section 10). |
| Custom authentication | No hosted auth provider. Email + password, email verification and sessions are built in-house on Convex (16-authentication). No 2FA. |
| No brokers | Every transaction has exactly two parties: a buyer and a seller. |
| Escrow.com is the content benchmark | The public site matches its breadth (category pages, how it works, fees, help centre, legal) with original copy and a stronger design. |

## Documents in this set

- §2 Product requirements: goals, users, features, rules.
- §3 Transaction lifecycle: statuses, flows, timers, edge cases.
- §4 Public website: sitemap and the spec for every page.
- §5 User dashboard: every screen and component.
- §6 Admin console: modules and approval rules (one role: super admin).
- §7 Technical architecture: stack, custody, chain watching, payouts.
- §8 Data model: Convex tables and indexes.
- §9 Backend functions, jobs, webhooks and integrations.
- §10 Security, risk and AML controls without KYC.
- §11 Notifications and email catalogue.
- §12 Website copy deck.
- §13 Legal and policy pages.
- §14 Build plan, QA and acceptance criteria.
- §15 Open decisions.
- §16 Authentication (custom).


---

# EscrowShield — 2. Product requirements

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

v1 is successful when two strangers can complete a crypto-paid deal end to end, with funds held safely and payouts approved by an admin, and when it is built from these specs without guesswork.

## Goals

- Make online and private sales between strangers safe when payment is in crypto.
- Give both parties a clear, live picture of where the money is at every step.
- Give admins full control over every movement of funds, with an audit trail.
- Rank for buyers and sellers searching for escrow and safe crypto payment, through a content-rich public site.

## Users

| Role | Who | Main jobs |
| --- | --- | --- |
| Buyer | Anyone paying for an item or service | Agree terms, pay in crypto, track delivery, inspect, accept or dispute |
| Seller | Anyone selling an item or service | Create or accept terms, deliver, upload proof, get paid |
| Visitor | Not signed in | Learn how it works, calculate fees, start a transaction |
| Super admin | EscrowShield owner/staff | Everything: approve releases and refunds, decide disputes, manage wallets, assets, fees, users and site content |

One account can be a buyer in one transaction and a seller in another.

## In scope for v1

1. Public marketing site with category, fee, security, help and legal pages (§4).
2. Accounts: sign up, email verification, sessions, profile, reputation.
3. Transactions: standard (single delivery) and milestone, created by either party.
4. Counterparty invites by email or link, including people without an account.
5. Terms negotiation: counter-offers before acceptance.
6. Crypto payment: a unique deposit address per transaction (per milestone for milestone deals), live confirmation tracking, handling of under- and overpayment.
7. Delivery: shipping with carrier and tracking, digital transfer proof, file uploads.
8. Inspection period with countdown; buyer accepts or opens a dispute.
9. Disputes: evidence, chat, admin decision (release, refund or split).
10. Admin-approved payouts and refunds (one admin approval, within that admin's limit).
11. Saved payout wallets, usable immediately.
12. Chat on every transaction, visible to admins.
13. Notifications: in-app, email, optional Telegram.
14. Admin console (§6).
15. Admin-managed crypto assets, networks, limits and fee tiers.
16. Admin-editable site content: FAQ, help articles, banners.
17. Audit log of every admin and money-related action.

## Out of scope for v1

- KYC or identity documents.
- Brokers or third-party transaction agents.
- Smart contracts or on-chain escrow logic.
- Fiat payments or fiat payouts.
- Public API for merchants (planned for v2).
- Native mobile apps (the web app is responsive).
- A marketplace listing or search for items. EscrowShield is not a store; deals are agreed elsewhere.

## Business rules

1. **Pricing.** A transaction is priced in one enabled asset on one network. The buyer pays that asset; the seller is paid the same asset.
2. **Fees.** A percentage fee from admin-set tiers, with a minimum fee per asset. At creation the parties choose who pays: buyer, seller or split 50/50. Fees are calculated and frozen when terms are accepted.
3. **Network fees.** Payout network fees are deducted from the amount sent and shown to the recipient before the transaction is funded.
4. **Payout and refund addresses.** The seller's payout address and the buyer's refund address must be on the transaction's network. Both are locked when terms are accepted.
5. **Payment window.** The buyer must fund the transaction within the payment window, 72 hours by default and set by admin. Otherwise it expires.
6. **Inspection period.** Chosen at creation: 1 to 30 days, default 3. It starts when the buyer confirms receipt or when delivery is marked complete, whichever comes first.
7. **No automatic payouts.** When the inspection period ends with no dispute, the transaction moves to **Accepted** and joins the admin release queue. It is never auto-released.
8. **Cancellation.** Either party can cancel before payment. After payment, cancelling needs both parties to agree plus an admin-approved refund.
9. **Disputes.** Only possible after funding and before acceptance. While a dispute is open the funds are frozen.
10. **Milestones.** Each milestone has its own amount, deliverable, payment, inspection and release. Up to 20 milestones per transaction.
11. **Limits.** Per-asset minimum and maximum transaction amounts, plus account-level limits that grow with completed transactions (§10).
12. **Prohibited items.** Weapons, drugs, stolen goods, counterfeit goods, adult content, financial instruments and anything illegal where either party is. The admin can cancel and refund such transactions.


---

# EscrowShield — 3. Transaction lifecycle

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

A transaction moves through 18 statuses. Only an admin action can take it into Payout processing, Refund processing or Completed.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> pending_acceptance: invite sent
    pending_acceptance --> negotiating: counter-offer
    negotiating --> pending_acceptance: revised terms
    pending_acceptance --> awaiting_payment: both accept (addresses lock)
    pending_acceptance --> expired: invite times out
    awaiting_payment --> payment_confirming: deposit seen
    awaiting_payment --> cancelled: cancelled before payment
    awaiting_payment --> expired: payment window ends
    payment_confirming --> underpaid: below amount due
    underpaid --> payment_confirming: top-up
    payment_confirming --> funded: confirmations reached
    funded --> in_delivery: seller ships / uploads proof
    in_delivery --> inspection: receipt confirmed
    inspection --> accepted: buyer accepts or timer ends
    funded --> disputed
    in_delivery --> disputed
    inspection --> disputed
    accepted --> payout_processing: ADMIN APPROVES RELEASE
    disputed --> payout_processing: ADMIN: release / split
    disputed --> refund_processing: ADMIN: refund / split
    funded --> refund_processing: ADMIN: refund (cancel / no-show)
    payout_processing --> completed: payout confirmed
    refund_processing --> refunded: refund confirmed
    completed --> [*]
    refunded --> [*]
```

`on_hold` can be applied by an admin to any funded state and lifted only by an admin. No transition into `payout_processing` or `refund_processing` happens without an admin approval.

The path runs left to right, then back, then down. Only the two highlighted steps move money, and each starts only after an admin approves.

## Statuses

| Status (code) | Label shown to users | Entered when | Who acts next |
| --- | --- | --- | --- |
| `draft` | Draft | Creator saves without sending | Creator |
| `pending_acceptance` | Waiting for the other party | Creator sends the invite | Counterparty |
| `negotiating` | Counter-offer received | A party edits terms before accepting | The other party |
| `awaiting_payment` | Awaiting payment | Both parties accept; addresses lock; deposit address issued | Buyer |
| `payment_confirming` | Payment detected, confirming | A deposit is seen on-chain below the required confirmations | System |
| `underpaid` | Partly paid | Confirmed deposits are below the amount due | Buyer (top up) |
| `funded` | Payment secured | Confirmed deposits reach the amount due | Seller |
| `in_delivery` | Shipped / delivered by seller | Seller marks shipped or uploads transfer proof | Buyer |
| `inspection` | Inspection period | Buyer confirms receipt, or the seller marks delivery complete | Buyer |
| `accepted` | Accepted, payout processing | Buyer accepts, or the inspection period ends with no dispute | Admin |
| `disputed` | In dispute | Buyer or seller opens a dispute after funding | Admin |
| `on_hold` | On hold | Admin places a hold (risk flag, investigation) | Admin |
| `payout_processing` | Payout sent | Admin approves release; payout broadcast | System |
| `refund_processing` | Refund sent | Admin approves refund; refund broadcast | System |
| `completed` | Completed | Payout transaction confirmed on-chain | — |
| `refunded` | Refunded | Refund transaction confirmed on-chain | — |
| `cancelled` / `expired` | Cancelled / Expired | Cancelled before payment, or the payment window ran out with nothing received | — |

A split decision in a dispute sends a payout and a refund together. The transaction is `completed` once both confirm, with resolution `split`.

## Standard transaction, step by step

1. **Create.** Buyer or seller enters: title, category, description, attachments, asset and network, price, inspection period, who pays the fee, delivery method (shipping, digital transfer, in person, service) and the counterparty's email or username.
2. **Invite.** The counterparty gets an email with a secure link. Someone without an account signs up from the link and lands on the transaction.
3. **Review and accept.** The counterparty accepts, rejects or proposes changes. Each counter-offer creates a new terms version; the history is kept. Accepting asks the seller for a payout address and the buyer for a refund address.
4. **Lock.** Terms, fees and both addresses are frozen. A unique deposit address is issued through the custody provider and the payment window starts.
5. **Pay.** The buyer sends crypto. The chain watcher reports each deposit; the page shows the confirmation count live.
6. **Funded.** The seller is told it is safe to deliver.
7. **Deliver.** Shipping: carrier plus tracking number. Digital: proof such as a domain push, credentials handover or files. Services: deliverable upload.
8. **Inspect.** The buyer confirms receipt; the inspection countdown starts.
9. **Accept or dispute.** The buyer clicks Accept, or opens a dispute with a reason and evidence.
10. **Release.** The transaction appears in the admin release queue. An admin checks it and approves. The payout is broadcast.
11. **Complete.** On confirmation both parties get a receipt and are asked to rate each other.

## Milestone transactions

- Created with 2 to 20 milestones, each with a title, deliverable description, amount and due date.
- Milestones are funded one at a time by default. An option lets the buyer fund all milestones up front.
- Each milestone follows payment → delivery → inspection → accepted → admin release on its own. The transaction completes when every milestone is completed or refunded.
- A dispute applies to one milestone and freezes only that milestone's funds.

## Timers (all admin-configurable)

| Timer | Default | What happens when it ends |
| --- | --- | --- |
| Invite response | 7 days | Transaction moves to `expired` |
| Payment window | 72 hours | No deposit: `expired`. Partial deposit: admin refund queue |
| Seller delivery window | Set at creation, default 7 days | Buyer can cancel; goes to the admin refund queue |
| Inspection period | 1–30 days, default 3 | Moves to `accepted` (release queue) |
| Dispute response | 72 hours per side | Admin can decide on the evidence so far |

Reminders go out at 50% and 90% of each timer.

## Edge cases and rules

| Case | Handling |
| --- | --- |
| Underpayment | Status `underpaid`; buyer asked to top up the difference to the same address before the window ends. Otherwise admin refunds what was received, less network fees. |
| Overpayment (above tolerance, default 0.5%) | The transaction proceeds; the excess is added to the buyer's refund on settlement. Admin sees it flagged. |
| Payment after expiry | Credited as an unmatched deposit; appears in the admin queue for a manual refund. |
| Wrong token on the right chain | Unmatched deposit; admin recovery with an optional recovery fee. |
| Wrong network | Usually unrecoverable unless the address is controlled on that network; support ticket; admin decides. |
| Chain reorganisation | Funds count only after the configured confirmations. A deposit that disappears moves the status back and alerts admin. |
| Payout fails | Status stays `payout_processing` with a failed flag; admin can retry. A payout is never retried automatically. |
| Seller never delivers | Buyer cancels after the delivery window; admin refund. |
| Both parties want to cancel after funding | Mutual cancel request; admin refund. |
| Account banned mid-transaction | The transaction goes `on_hold`; admin decides each case. |
| Asset disabled mid-transaction | Existing transactions continue; only new transactions are blocked. |


---

# EscrowShield — 4. Public website

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

The public site has over 40 routes. All of them share the landing page's design language: navy hero bands, emerald actions, Space Grotesk headings, Inter body and mono type for addresses. Every page is server-rendered for SEO, responsive from 360 px, and has its own title, meta description, Open Graph image and JSON-LD (Organization, FAQPage, BreadcrumbList where relevant).

## Sitemap

| Group | Route | Page |
| --- | --- | --- |
| Core | `/` | Home (landing) |
| Core | `/how-it-works` | How escrow works |
| Core | `/fees` | Fees and calculator |
| Core | `/security` | Security and custody |
| Core | `/supported-crypto` | Accepted assets and networks (live from admin settings) |
| Core | `/why-crypto-escrow` | Comparison with direct payment and bank escrow |
| Use cases | `/escrow/domains` | Domains and websites |
| Use cases | `/escrow/vehicles` | Cars, motorcycles, boats, machinery |
| Use cases | `/escrow/electronics` | Electronics |
| Use cases | `/escrow/merchandise` | General merchandise |
| Use cases | `/escrow/services` | Services and milestone payments |
| Use cases | `/escrow/luxury` | Jewelry, watches and luxury |
| Use cases | `/escrow/digital-goods` | Software, licences, digital products |
| Use cases | `/escrow/business-sales` | Online businesses and websites |
| For you | `/buyers` | Guide for buyers |
| For you | `/sellers` | Guide for sellers |
| For you | `/business` | High-volume sellers and agencies |
| Help | `/help` | Help centre home with search |
| Help | `/help/[category]` | Article category list |
| Help | `/help/[category]/[slug]` | Article |
| Help | `/faq` | Full FAQ |
| Help | `/disputes` | How disputes work |
| Help | `/fraud-prevention` | Spotting scams, safe-trading tips |
| Help | `/status` | Platform and network status (deposit delays by chain) |
| Company | `/about` | About EscrowShield |
| Company | `/contact` | Contact form and support channels |
| Company | `/blog`, `/blog/[slug]` | Articles for SEO and education |
| Legal | `/legal/terms` | Terms of service |
| Legal | `/legal/privacy` | Privacy policy |
| Legal | `/legal/aml` | AML and acceptable-use policy |
| Legal | `/legal/prohibited-items` | Prohibited items |
| Legal | `/legal/escrow-instructions` | Escrow instructions (how funds are held and released) |
| Legal | `/legal/cookies` | Cookie policy |
| Auth | `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/invite/[token]` | Authentication and invite landing |

## Shared components

- **Header:** logo; nav with a Use-cases mega-menu (the 8 categories, each with icon and one line), How it works, Fees, Security, Help; Log in; Start a transaction. Sticky on scroll with a compact height and a blurred navy background. Mobile: full-screen sheet menu.
- **Footer:** four link columns (Escrow services, Support, Company, Legal), supported-asset strip, social links, legal entity line.
- **Fee calculator** (reused on Home, Fees and every use-case page): role (buying or selling), amount, asset chip picker (only enabled assets), fee payer, output (fee, buyer pays, seller receives, estimated network fee). Reads live fee tiers and asset limits from the backend; shows out-of-range errors.
- **Start-transaction widget:** asset + amount + category + "I'm buying / selling"; sends a signed-out user to sign up with the values kept.
- **How-it-works stepper:** 5 animated steps, with a category-specific variant.
- **CTA band**, **FAQ accordion** (content from admin CMS), **trust strip**, **breadcrumbs**.

## Page specifications

**Home (`/`)** follows the canvas design. Sections in order:

1. Hero with the calculator.
2. Promise strip.
3. How it works, with category tabs.
4. Live transaction preview.
5. Category grid.
6. Comparison table.
7. Security.
8. Fees summary.
9. FAQ: 6 items from the CMS.
10. CTA.
11. Footer.

Framer Motion: section fade-up on scroll, a draw-on timeline in the preview, a count-up for the calculator output.

**How it works:** a hero; a 5-step flow, each step with an illustration and the detail for buyer and seller side by side; milestone flow; what admins do ("every payout is approved by a person"); timers explained; a dispute summary linking to `/disputes`; CTA.

**Fees:** a large calculator; the fee tier table; minimum fees per asset; who can pay the fee; network fees explained; worked examples (a small, a medium and a milestone deal); FAQ about fees.

**Security:** custody model (provider, segregated deposit addresses, hot/cold split); human approval of every payout; payout addresses locked per transaction; account security (strong passwords, login rate limits); on-chain screening; incident and disclosure contact. Only real, verifiable claims.

**Supported crypto:** a table of each enabled asset and network with minimum and maximum amounts, required confirmations, typical confirmation time, and a warning about matching the network. Generated from the `assets` table.

**Use-case pages (8):** one template filled from a content file per category:

- Hero with category headline and calculator preset to that category.
- The category's 5-step flow.
- What to include in the terms (e.g. VIN for vehicles, registrar for domains).
- Delivery and inspection guidance.
- Common scams in this category and how escrow prevents them.
- Category FAQ (5–8 items).
- Related categories; CTA.

**Buyers / Sellers guides:** long-form, step-by-step guides with screenshots of the dashboard, checklists and a safe-trading section.

**Business:** for repeat sellers and agencies. Milestone deals, bulk transaction tips, a dedicated support contact form; "API coming soon" with a waitlist email capture.

**Help centre:** search across articles (Convex full-text search); categories:

- Getting started
- Paying
- Delivering
- Inspection and acceptance
- Disputes
- Payouts and refunds
- Wallets and networks
- Account and security
- Fees

Each article has a title, updated date, body (rich text from the CMS), related articles, a "Was this helpful?" vote and a contact-support link.

**Disputes:** when you can open one, what evidence helps, timelines, possible outcomes (release, refund, split), what admins look at.

**Fraud prevention:**

- Fake escrow sites and how to check you are on the real domain.
- Sellers asking to be paid outside the platform.
- Fake "payment secured" screenshots: always check your own dashboard.
- Wrong-network tricks.
- How to report a user.

**Status:** per-network deposit and payout health (operational, delayed, paused) set by admin, plus incident notes.

**About:** mission, how the company operates and is accountable, contact. No invented numbers or team members; real content to be supplied.

**Contact:** form (name, email, topic, transaction ID optional, message) saved to `supportTickets` and emailed to support; response-time statement; links to help.

**Auth pages:** split layout (form on the left, navy brand panel on the right). Sign up: email, password, accept terms, then verify email (required before the first transaction). **Invite landing:** shows the transaction summary (title, amount, asset, the other party's username) before asking the visitor to sign in or sign up.


---

# EscrowShield — 5. User dashboard

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

The dashboard lives at `/app` and has 11 screens, all built on the canvas's user-dashboard layout: a navy sidebar, a light content area, and real-time updates through Convex subscriptions. No page needs a refresh to show a new deposit, message or status. The design's "Verified · Level 2" badge and Verification menu item are removed; they are replaced by an account-limit indicator (§10).

## Navigation

Sidebar: New transaction (primary button), Overview, Transactions (badge = items needing action), Payout wallets, Disputes, Notifications, Settings, Help. Top bar: page title, global search (transaction ID, title, counterparty), notifications bell, avatar menu (profile, security, sign out). Mobile: the sidebar becomes a bottom tab bar (Overview, Transactions, New, Notifications, More).

## Screens

**1. Overview (`/app`)**

- Greeting and a one-line summary ("2 transactions need you").
- KPI cards: held in escrow for you (USD estimate, plus per-asset breakdown on hover), needs your action, payouts in processing, completed deals and rating.
- Action cards: one per transaction needing the user, with the task, the deadline countdown and a primary button (Pay now, Mark as shipped, Accept delivery, Respond to counter-offer, Respond to dispute).
- Recent transactions (latest 5), recent activity feed, payout wallet summary.
- Empty state for new users: a 3-step explainer and a "Create your first transaction" button.

**2. New transaction wizard (`/app/transactions/new`)**, 5 steps with a live summary panel on the right:

1. **Role and type:** I'm buying or I'm selling; standard or milestone.
2. **Item:** title, category, description (rich text), condition, quantity, attachments (images, PDFs; max 10 files, 20 MB each).
3. **Price and payment:**
   - asset and network chips (enabled only) and amount, with min/max validation;
   - fee payer; live fee breakdown;
   - for milestones, a milestone table builder (title, deliverable, amount, due date), with the total kept in sync.
4. **Delivery and inspection:**
   - delivery method;
   - shipping details (who pays shipping, ship-from country) when relevant;
   - delivery window;
   - inspection period (1–30 days).
5. **Counterparty and review:** email or username; optional message; terms checkbox; then Send invite. Draft auto-saves at every step.

**3. Transactions list (`/app/transactions`)**

- Tabs: Needs action, Active, Completed, Cancelled.
- Filters: role, status, asset, category, date range.
- Search; sortable columns: title + ID, role, counterparty, amount + asset, status pill, next deadline.
- Row click opens the detail; CSV export of the user's own history.

**4. Transaction detail (`/app/transactions/[id]`)** follows the canvas design and changes with status and role:

- Header: ID, category, status pill, title, role line, total.
- Progress bar: 5 stages; milestone deals show a milestone list instead.
- Context panel, which is the main area:
  - **Terms pending:** terms diff against the previous version; Accept / Counter / Decline; the address entry form.
  - **Awaiting payment:** amount, deposit address with copy button and QR, network warning, countdown, live confirmation count, deposit history.
  - **Funded (seller view):** "Payment secured — deliver now"; mark shipped (carrier, tracking, ship date, files) or upload transfer proof.
  - **In delivery / inspection (buyer view):** delivery proof, tracking link, Confirm receipt, Accept, Open dispute; inspection countdown.
  - **Accepted / payout processing:** "Accepted. EscrowShield is processing the payout"; then the payout tx hash with an explorer link.
  - **Disputed:** dispute summary, evidence list, submit evidence, admin messages, proposed outcome.
  - **Completed:** receipt summary, download receipt (PDF), rate counterparty.
- Also on the page: agreed terms with version history; attachments; activity timeline (every event with a timestamp); chat (text, images, files; admin messages styled in emerald); parties card (usernames, member since, completed deals, rating); a cancel / help card that changes with status.

**5. Payout wallets (`/app/wallets`)**

- List of saved addresses per asset and network, each with a label and a remove action.
- Add-wallet form: asset/network select, address with format validation per chain, label. The wallet is usable immediately.

**6. Disputes (`/app/disputes`):** list of the user's disputes with status (Open, Awaiting your response, Under decision, Resolved) and outcome; links to the transaction.

**7. Notifications (`/app/notifications`):** full feed, filter by unread, mark all read.

**8. Settings:**

- **Profile:** username (unique, changeable once in 30 days), display name, avatar, country (optional, for display), bio.
- **Security:** password change, login history, anti-phishing code shown in every email.
- **Notifications:** per-event email / in-app / Telegram toggles; connect Telegram.
- **Limits:** current account tier and limits, and what unlocks the next tier.
- **Close account:** only with no active transactions.

**9. Public profile (`/u/[username]`):** username, member since, completed deals, rating and recent reviews. Shown to counterparties; no private data.

**10. Receipts:** a printable receipt page per completed transaction, with a PDF download.

**11. Help inside the app:** a slide-over with search across help articles and a contact-support form that pre-fills the current transaction.

## UX rules

- Every money amount shows the asset symbol and network. USD estimates are labelled "≈" and never used for settlement.
- Addresses and hashes use mono type, are truncated in the middle, and have a copy button.
- Destructive actions (cancel, dispute, remove wallet) need a confirmation dialog stating the consequence.
- Status pills use one fixed colour map, the same everywhere, including emails.


---

# EscrowShield — 6. Admin console

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

The admin console at `/admin` is where every fund movement is decided. It has 16 modules, a single admin role (super admin) and an append-only audit log. It is a separate route group with its own layout (the darker sidebar from the canvas). Access needs a super admin account and, if one is set, an IP allowlist.

## Admin role

There is one admin role: **super admin**. Every super admin can do everything in the console:

- view all transactions, users and chats, and message users;
- approve releases, refunds, splits and recoveries;
- decide disputes; place and lift holds;
- manage wallets, sweeps and gas;
- manage assets, networks, fees and platform settings;
- suspend or ban users;
- edit site content;
- invite or deactivate other super admins;
- read and export the audit log.

There are no per-admin approval limits. More than one super admin account can exist; each action is logged against the person who took it.

## Approval rules

1. Every release, refund, split, recovery and wallet sweep is an approval request with an amount, a destination and a reason.
2. Each request needs one approval from a super admin.
3. No admin can approve a request on a transaction they are a party to.
4. Destination addresses come only from the locked transaction record. An admin can never type a payout address.
5. Refunds to a different address than the locked refund address need a written reason, recorded in the audit log.
6. Approved requests go to the payout worker. Failed broadcasts return to the queue as "Failed, retry" and never retry on their own.
7. Approval requests expire after 24 hours unactioned and must be re-created.

## Modules

**1. Overview:** KPI cards (funds held by asset and total, items awaiting decision with the oldest age, open disputes with SLA breaches, payouts processing, fees earned this month); alert banners (low gas, hot-wallet threshold, chain-watcher lag, AML flags); my pending tasks.

**2. Release and refund queue:** the canvas design.

- Rows: accepted transactions and milestones; refund cases (expired-with-funds, cancellations, seller no-show); dispute outcomes ready to execute.
- Columns: ID and title, parties, amount and net, reason, checks (deposit confirmed, AML result, wallet age, account flags), age, decision buttons (Release, Refund, Hold).
- The side panel opens the full case: timeline, chat, evidence, deposits, locked addresses.
- Bulk select is allowed only for low-value, all-checks-green items.

**3. Transactions:** search and filter everything (status, asset, amount range, date, user, flags). The detail view shows all user-visible data plus internal notes, risk events, raw deposit and payout records, terms versions and the full event log. Actions: hold, add note, message, force-expire (with a reason).

**4. Disputes:**

- Queue sorted by SLA.
- Dispute workspace: claims from both sides, evidence gallery, chat, a request-information action with a deadline, internal notes.
- Decision form: outcome (release, refund or split), percentage or amounts, a reason visible to both parties and an internal reason. Submitting creates the approval request(s).

**5. Deposits:** live feed of every on-chain deposit; unmatched deposits (late, wrong token, unknown address) with recover/refund actions; deposits stuck below confirmations.

**6. Payouts:** every outbound transfer with status (queued, broadcast, confirmed, failed), tx hash, network fee; retry for failed items (needs a new approval).

**7. Users:**

- Search by email, username, wallet address.
- Profile view: transactions, wallets, sessions, login history with IP and country, risk score, notes, tier.
- Actions: adjust tier, suspend, ban, force password reset (with a reason), force sign-out.

**8. Risk and AML:** screening results on incoming funds; flagged transactions; rule editor for risk rules (§10); a watchlist of addresses.

**9. Crypto assets:** the canvas toggles.

- Per asset and network: enabled, deposit enabled, payout enabled, min and max amount, required confirmations, overpayment tolerance, payout network-fee policy, explorer URL template, provider asset ID.
- Disabling an asset affects only new transactions.

**10. Treasury and wallets:** balances per asset (hot, cold, deposit addresses not yet swept); sweep jobs; gas balances per chain with low thresholds; a reconciliation report comparing funds held (transactions) with funds on wallets, flagging any mismatch.

**11. Fees:** tier editor (amount bands and percentages per asset family), minimum fee per asset, recovery fee, effective dates (a change applies only to transactions created after it).

**12. Platform settings:** timers (§3), account-tier limits, maintenance mode, network status flags for `/status`.

**13. Content CMS:** FAQ items, help-centre categories and articles (rich text, SEO fields, draft/published), blog posts, site-wide announcement banner, use-case page FAQs.

**14. Support tickets:** contact-form and in-app tickets with status and replies by email.

**15. Admin team:** invite and deactivate super admins.

**16. Audit log:** append-only list of every admin action and every system money event (who, what, before and after, IP, time); filter and CSV export. No one can edit or delete entries.

## Reports (in Overview, exportable)

- Volume and count by asset, category and status.
- Fees earned by period.
- Dispute rate and outcomes.
- Average time to release.
- Funds held over time.
- Reconciliation history.


---

# EscrowShield — 7. Technical architecture

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

EscrowShield runs as one Next.js app on Vercel with Convex as the database and backend. A third-party custody/wallet provider handles keys, deposit addresses, deposit detection and payouts; the platform never holds private keys on its own servers.

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Web app | Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, Framer Motion | Public site server-rendered; `/app` and `/admin` client-heavy with Convex subscriptions |
| Backend and database | Convex | Queries, mutations, actions, HTTP actions (webhooks), scheduled functions, crons, file storage, full-text search |
| Auth | Custom (see 16-authentication) | Email + password (Argon2id), email verification, server-side sessions in Convex, short-lived ES256 JWTs for the Convex client via a custom JWT provider |
| Custody and payments | Wallet-as-a-service / custody provider (§15 decision) | Deposit address per transaction, deposit webhooks, withdrawals with idempotency keys, balance APIs |
| On-chain screening | Blockchain analytics/AML API (§15 decision) | Risk score of the sending address for every deposit |
| Email | Resend + React Email | Transactional emails (§11) |
| Telegram | Telegram Bot API | Optional notifications after the user links an account |
| Price estimates | Market price API, cached 60 s | Display-only USD estimates and USD-equivalent limits |
| PDF | @react-pdf/renderer | Receipts and statements |
| Monitoring | Sentry (errors), uptime checker, Convex logs streamed to a log tool | Alerts to the admin channel |
| Hosting | Vercel (web), Convex Cloud (backend) | Separate dev, staging and production deployments |

## Components

1. **Web app:** public pages, `/app`, `/admin`. Talks only to Convex. Middleware enforces auth and admin route protection.
2. **Convex core:** the transaction state machine as the single source of truth. Every status change goes through one internal mutation `transitions.apply(txId, event)` that checks allowed transitions, writes the event and schedules side effects (emails, timers).
3. **Custody adapter:** a TypeScript module in Convex actions with one interface (`createDepositAddress`, `getDeposits`, `createWithdrawal`, `getWithdrawal`, `getBalances`, `validateAddress`). The provider can be swapped without touching business logic.
4. **Webhook receiver:** a Convex HTTP action at `/webhooks/custody` that verifies the provider signature, stores the raw event (idempotent by event ID), then calls internal mutations.
5. **Reconciliation crons:** poll the provider every 2 minutes for deposits and withdrawals in case a webhook is missed; confirmation counts update from these.
6. **Payout worker:** an internal action that runs only when an approval request reaches "approved". It sends the withdrawal with the approval ID as the idempotency key, then tracks it to confirmation.
7. **Screening worker:** on each new deposit, calls the AML API and writes a risk result; a high score places the transaction on hold.
8. **Notification dispatcher:** fan-out of in-app, email and Telegram notifications from transaction events.
9. **Timer scheduler:** Convex scheduled functions for every deadline (payment window, inspection end, reminders), cancelled and rescheduled when status changes.

## Money flow

1. Terms accepted → `createDepositAddress(asset, network, txId)` → address stored on the transaction.
2. Buyer pays → provider sees the deposit → webhook → `deposits` row (status confirming) → screening → confirmations reach the asset's threshold → transaction funded.
3. Deposits are swept to the platform's omnibus or vault wallet by the provider's policy. The ledger (`ledgerEntries`) tracks each transaction's balance whatever wallet the coins physically sit in.
4. Admin approves → `approvalRequests` approved → payout worker → `createWithdrawal` to the locked address → `payouts` row → confirmations → transaction completed.

## Double-entry ledger

Every movement writes balanced ledger entries in the asset's smallest unit (integers as strings, never floats). Accounts:

- `escrow:<txId>`
- `fees:revenue`
- `network_fees`
- `unmatched`
- `external`

A deposit credits `escrow:<txId>`; a release debits it and credits `external` (seller) and `fees:revenue`. Reconciliation compares the ledger total per asset with provider balances every hour.

## Environments and secrets

- **dev:** provider testnet/sandbox.
- **staging:** testnet, production-like data.
- **production.**

Provider API keys, webhook secrets and the AML key live only in Convex environment variables, never in the Next.js client. The provider account itself is set up with its own controls: withdrawal allowlist policies where supported, an API key with withdraw-only scope, and IP allowlist for the Convex egress where supported.

## Performance and reliability targets

- Public pages: Lighthouse 95+ performance and SEO, LCP under 2.0 s on 4G.
- Deposit shown in the UI within 30 s of the provider seeing it.
- Zero duplicate payouts: enforced by idempotency keys plus a unique index on approval request → payout.
- Every external call is retried with exponential backoff, except payout creation. A payout call is retried only when the provider confirms no withdrawal exists for the idempotency key.


---

# EscrowShield — 8. Data model

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

The Convex schema has 32 tables (28 below plus 4 auth tables in 16-authentication). Crypto amounts are always stored as strings of integer base units (e.g. USDT with 6 decimals: `"9849000000"`) and handled with BigInt; display formatting happens only in the UI. Every table has Convex's `_id` and `_creationTime`; `updatedAt` is added where rows change.

## Accounts

| Table | Key fields | Indexes |
| --- | --- | --- |
| `users` | email, emailVerifiedAt?, username, displayName, avatarStorageId, country?, bio?, status (active, suspended, banned), tier (1–4), riskScore, completedCount, ratingAvg, ratingCount, telegramChatId?, antiPhishingCode, createdAt | by_email, by_username, by_status |
| `admins` | userId, active, ipAllowlist[], invitedBy, createdAt (every admin is a super admin) | by_userId |
| `payoutWallets` | userId, assetKey, address, memo?, label, status (active, removed) | by_user, by_user_asset, by_address |
| `sessionsLog` | userId, event (login, logout, password_reset, failed_login), ip, country, userAgent, at | by_user_at |
| `notificationPrefs` | userId, map of eventKey → {inApp, email, telegram} | by_user |

## Transactions

| Table | Key fields | Indexes |
| --- | --- | --- |
| `transactions` | ref (ES-xxxxx), type (standard, milestone), status, title, category, creatorId, buyerId?, sellerId?, inviteEmail?, inviteTokenHash?, assetKey, amount, feePayer, feeAmount, buyerFee, sellerFee, currentTermsVersion, deliveryMethod, deliveryWindowDays, inspectionDays, sellerPayoutAddress?, buyerRefundAddress?, depositAddress?, depositAddressProviderId?, amountReceived, paymentDeadline?, inspectionEndsAt?, holdReason?, resolution?, flags[], updatedAt | by_ref, by_status, by_buyer_status, by_seller_status, by_creator, by_depositAddress, by_inviteTokenHash |
| `termsVersions` | txId, version, proposedBy, snapshot (title, description, amount, fees, inspection, delivery, milestones), status (proposed, accepted, superseded, declined), at | by_tx_version |
| `milestones` | txId, index, title, deliverable, amount, dueDate, status (same codes as transactions), depositAddress?, amountReceived, inspectionEndsAt?, feeAmount | by_tx_index, by_status, by_depositAddress |
| `attachments` | txId, uploaderId, storageId, fileName, mime, size, purpose (terms, delivery_proof, evidence, chat) | by_tx_purpose |
| `deliveries` | txId, milestoneId?, method, carrier?, trackingNumber?, trackingUrl?, notes, proofAttachmentIds[], markedAt, receivedAt? | by_tx |
| `txEvents` | txId, milestoneId?, type, fromStatus?, toStatus?, actorType (user, admin, system), actorId?, data, at | by_tx_at |
| `messages` | txId, senderId, senderType (user, admin, system), body, attachmentIds[], readBy[], at | by_tx_at |
| `ratings` | txId, fromUserId, toUserId, stars (1–5), comment?, at | by_toUser, by_tx_from |
| `disputes` | txId, milestoneId?, openedBy, reason (not_received, not_as_described, damaged, other), description, status (open, awaiting_buyer, awaiting_seller, deciding, resolved), outcome? (release, refund, split), splitSellerAmount?, splitBuyerAmount?, publicReason?, internalReason?, decidedBy?, responseDeadline, resolvedAt? | by_status, by_tx |
| `disputeEvidence` | disputeId, submittedBy, text, attachmentIds[], at | by_dispute |

## Money

| Table | Key fields | Indexes |
| --- | --- | --- |
| `assets` | key (e.g. USDT_TRON), symbol, network, decimals, providerAssetId, enabled, depositEnabled, payoutEnabled, minAmount, maxAmount, confirmations, overpayTolerancePct, explorerTxUrl, explorerAddressUrl, addressRegex, memoRequired, sortOrder | by_key, by_enabled |
| `feeTiers` | assetFamily (stable, btc, eth, …), fromUsd, toUsd?, pct, minFee, effectiveFrom | by_family_effective |
| `deposits` | txId?, milestoneId?, assetKey, address, providerDepositId, txHash, fromAddress, amount, confirmations, status (confirming, confirmed, reversed, unmatched, recovered, refunded), amlScore?, amlResult?, seenAt, confirmedAt? | by_providerId, by_tx, by_status, by_txHash |
| `approvalRequests` | kind (release, refund, split_release, split_refund, recovery, sweep), txId?, milestoneId?, depositId?, assetKey, amount, networkFeeEstimate, destination, reason, createdBy, approvedBy?, approvedAt?, approverIp?, status (pending, approved, rejected, expired, executed, failed), expiresAt | by_status, by_tx, by_createdBy |
| `payouts` | approvalRequestId (unique), kind (payout, refund, recovery), txId?, assetKey, amount, networkFee?, destination, providerWithdrawalId, idempotencyKey, txHash?, status (queued, broadcast, confirmed, failed), error?, at | by_approvalRequest, by_status, by_tx |
| `ledgerEntries` | journalId, account, assetKey, debit, credit, refType, refId, at | by_account_asset, by_journal |
| `webhookEvents` | provider, eventId (unique), type, payload, processedAt?, error? | by_eventId |
| `riskEvents` | userId?, txId?, rule, severity, details, resolvedBy?, at | by_tx, by_user, by_unresolved |

## Platform

| Table | Key fields | Indexes |
| --- | --- | --- |
| `settings` | key, value (timers, thresholds, tier limits, maintenance flags, network status) | by_key |
| `notifications` | userId, type, title, body, link, txId?, readAt?, at | by_user_read_at |
| `contentItems` | kind (faq, help_article, help_category, blog_post, banner, usecase_faq), slug, title, body, seoTitle, seoDescription, category?, status (draft, published), order, updatedBy, publishedAt | by_kind_slug, by_kind_status; search index on title + body |
| `supportTickets` | userId?, email, topic, txRef?, message, status (open, pending, closed), assignedTo?, replies[] | by_status, by_user |
| `auditLog` | actorType, actorId, action, entityType, entityId, before?, after?, ip?, at | by_entity, by_actor_at, by_at |

## Integrity rules enforced in code

- `payouts.approvalRequestId` is unique: a mutation checks the index before inserting, inside the same transaction.
- `webhookEvents.eventId` is unique, which makes webhook processing idempotent.
- A transaction's `sellerPayoutAddress` and `buyerRefundAddress` cannot change after `awaiting_payment`; the mutation rejects any attempt.
- `auditLog` and `ledgerEntries` have insert-only mutations; no update or delete function exists for them.


---

# EscrowShield — 9. Backend functions, jobs and integrations

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

All business logic lives in Convex functions grouped by module. Public functions check the caller's identity first (and admin status for admin functions); anything that moves state or money is an internal function that only other server functions can call.

## Function modules

| Module | Public queries | Public mutations | Internal / actions |
| --- | --- | --- | --- |
| `auth` | currentSession, loginHistory | — | HTTP: /auth/signup, /auth/verify-email, /auth/login, /auth/logout, /auth/forgot, /auth/reset, /auth/token-check, /auth/change-password, /auth/change-email; verifyPasswordConfirm (Node action) |
| `users` | me, publicProfile, myLimits | updateProfile, setUsername, setNotificationPrefs, linkTelegram | recomputeTier, recomputeRating |
| `transactions` | list (filters), get, needsAction, search | createDraft, updateDraft, sendInvite, acceptTerms, proposeTerms, declineTerms, cancel, requestMutualCancel, confirmReceipt, accept | issueDepositAddress (action), applyTransition, expire, startInspection, endInspection |
| `milestones` | listForTx | fundNext, markDelivered, acceptMilestone | issueMilestoneAddress |
| `invites` | getByToken | claim | sendInviteEmail |
| `deliveries` | getForTx | markShipped, uploadProof | — |
| `messages` | listForTx | send, markRead | postSystemMessage |
| `disputes` | getForTx, listMine | open, submitEvidence | setDeadline, autoAdvance |
| `wallets` | listMine | addWallet, removeWallet | — |
| `files` | — | generateUploadUrl, attach | scanAndValidate (type, size) |
| `notifications` | listMine, unreadCount | markRead, markAllRead | dispatch (in-app, email, telegram) |
| `fees` | quote (public, for the calculator) | — | freezeForTx |
| `assets` | listEnabled (public) | — | — |
| `content` | getPage, listFaq, searchHelp, getArticle | voteHelpful | — |
| `support` | — | createTicket | notifySupport |
| `custody` | — | — | createDepositAddress, createWithdrawal, getWithdrawal, listDeposits, getBalances, validateAddress (provider adapter) |
| `webhooks` | — | — | HTTP: /webhooks/custody, /webhooks/telegram |
| `deposits` | — | — | recordDeposit, updateConfirmations, matchDeposit, markUnmatched, screen (AML action) |
| `payouts` | — | — | execute (action, idempotent), track, markFailed |
| `ledger` | — | — | post (balanced journal), balanceOf, reconcile |
| `admin.*` | queue, txDetail, users, deposits, payouts, disputes, treasury, reports, audit | createApproval, approve, reject, hold, releaseHold, decideDispute, suspendUser, updateAsset, updateFeeTier, updateSetting, upsertContent, manageAdmin | assertAdmin, writeAudit |

## The transition function

`applyTransition(txId, event, actor)` is the only code that changes `transactions.status` or `milestones.status`. It:

1. loads the record;
2. looks up `(currentStatus, event)` in a typed transition table;
3. rejects anything not listed;
4. writes the new status and a `txEvents` row;
5. cancels and reschedules the timers for that status;
6. calls `notifications.dispatch` for each party;
7. writes `auditLog` when the actor is an admin.

The same table drives the UI's allowed actions, so the frontend never offers an action the backend would refuse.

## Scheduled jobs (crons)

| Job | Every | Does |
| --- | --- | --- |
| Reconcile deposits | 2 min | Polls the provider for deposits on open addresses; catches missed webhooks; updates confirmations |
| Track payouts | 1 min | Updates broadcast payouts until confirmed or failed |
| Ledger reconciliation | 1 h | Compares the ledger with provider balances per asset; raises an alert on any mismatch |
| Gas and hot-wallet check | 15 min | Alerts admins when a chain's gas or the hot wallet drops below its threshold |
| Expire approval requests | 15 min | Pending approvals older than 24 h become expired |
| Price cache | 1 min | Refreshes USD estimates for enabled assets |
| Digest emails | Daily 08:00 WAT | Admin summary: queue size, disputes nearing SLA, reconciliation result |
| Cleanup | Daily | Removes abandoned drafts after 30 days and expired invite tokens |

Per-transaction deadlines (payment window, inspection end, reminders, dispute responses) are one-off scheduled functions, not crons.

## Webhooks in

| Source | Endpoint | Verification | Events handled |
| --- | --- | --- | --- |
| Custody provider | `/webhooks/custody` | HMAC or signature header per provider docs; reject if the timestamp is older than 5 min | Deposit detected, deposit confirmations, withdrawal status |
| Telegram | `/webhooks/telegram` | Secret token header | /start linking, /status command |

All handlers store the raw event first (unique by event ID), return 200 quickly, then process in a scheduled function.

## Rate limits

Uses the Convex rate limiter component:

- sign-in attempts: 5 per 15 min per account;
- transaction creation: 20 per day per user (tier-based);
- messages: 30 per minute;
- wallet add: 5 per day;
- support tickets: 5 per hour per IP;
- fee quote: 60 per minute per IP.

## Integration checklist per provider

Covered by the custody adapter:

- address creation per asset;
- address validation;
- memo/tag support (for chains that need one);
- deposit webhook payload mapping;
- confirmation counting source;
- withdrawal creation with idempotency;
- withdrawal fee estimate;
- testnet availability;
- sweep policy;
- balance endpoints.

Each must be confirmed against the chosen provider's documentation before Milestone 3 (§14).


---

# EscrowShield — 10. Security, risk and AML controls

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

With KYC removed, protection rests on three things: limits that grow with an account's proven history, screening of every incoming deposit, and a person approving every outgoing payment. Running without identity checks while holding other people's funds may conflict with crypto regulation where EscrowShield operates. This needs a lawyer's view before launch (§15).

## Account tiers (replace KYC levels)

Tiers rise automatically from history; an admin can raise or lower one manually. Limits are USD-equivalent and set in admin settings; the numbers below are starting defaults.

| Tier | How it's reached | Max per transaction | Max held in escrow at once | Monthly volume |
| --- | --- | --- | --- | --- |
| 1 New | Email verified | 1,000 | 2,000 | 5,000 |
| 2 Established | 3 completed deals, account 14+ days old, no disputes lost | 10,000 | 20,000 | 50,000 |
| 3 Trusted | 15 completed deals, account 90+ days old, rating ≥ 4.5 | 50,000 | 100,000 | 250,000 |
| 4 Custom | Set by an admin after review | Custom | Custom | Custom |

A transaction is checked against both parties' limits; the lower one applies.

## Risk rules (automatic flags)

Each rule writes a `riskEvents` row. High severity puts the transaction on hold until an admin clears it.

| Rule | Severity |
| --- | --- |
| Deposit's sending address scores high-risk on the AML screen (sanctions, darknet, mixer, stolen funds) | High: hold, admin review |
| Deposit address appears on the internal watchlist | High |
| Buyer and seller share a login IP, device fingerprint or payout/refund address | High: possible self-dealing |
| Account under 7 days old with a transaction over 50% of its tier limit | Medium |
| More than 3 cancellations after funding in 30 days | Medium |
| Overpayment over tolerance, or several partial deposits | Low |

## Account security

- **Simple sign-in:** email and password only; no 2FA, no password re-entry for sensitive actions. Payout wallets are usable as soon as they are saved.
- **Anti-phishing code:** chosen by the user, shown in every EscrowShield email.
- **Password rules:** 10–128 characters, checked against the Have I Been Pwned breached list; Argon2id hashing (full detail in 16-authentication).

## Admin security

- Optional IP allowlist; admin sessions expire after 8 hours.
- One role (super admin), one approval per request; no admin can act on a transaction they are a party to.
- Payout destinations come only from locked records; no free-text address field anywhere in admin.
- Admin accounts are separate from any user account they own.

## Application security

- Every Convex public function validates arguments with `v` validators and checks the caller's identity and, for admin functions, that the caller is an active admin.
- Internal functions are used for all state and money changes.
- Files: type allowlist (images, PDF, ZIP up to 20 MB); stored privately; served only to the transaction's parties and admins; image EXIF stripped.
- Content Security Policy, HSTS, secure cookies, and no third-party scripts on `/app` and `/admin` beyond what auth needs.
- Webhook signatures verified; replay windows enforced.
- Secrets only in server environments; rotated every 90 days and on any staff change.
- Dependency scanning in CI; a third-party penetration test before public launch.

## Custody controls

- Keys held by the custody provider (MPC or HSM-backed), never on EscrowShield servers.
- Provider-side policies where offered: withdrawal amount limits, destination rules, a separate API key with withdraw-only permission for the payout worker.
- Hot wallet kept to the payouts expected over the next 24–48 h; the rest in cold or vault storage, moved by an admin-approved sweep.
- Hourly reconciliation; a mismatch above dust levels pauses all payouts for that asset and alerts all admins.

## Incident response

1. Kill switch in admin settings: pause all payouts, pause one asset, or put the site in read-only maintenance.
2. Runbooks for: suspected compromised admin account; reconciliation mismatch; provider outage; chain halt or reorg; a phishing domain impersonating EscrowShield.
3. User communication via `/status`, an in-app banner and email.


---

# EscrowShield — 11. Notifications and emails

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

Every status change notifies the people it affects. In-app notifications are always on; email and Telegram follow user preferences, except security and money emails, which cannot be turned off.

## Email design

- React Email templates sent through Resend from `notifications@` (transactional) and `support@` (replies).
- Layout: navy header with logo, the user's anti-phishing code in the header strip, white body, one emerald primary button, a transaction summary card (ref, title, amount, asset, status pill), footer with a help link and a warning that the email will never ask for passwords or ask the reader to send crypto anywhere except their transaction page.
- Plain-text version for every email. Links go to `/app/...` routes only; no deposit addresses in emails (users must read them in the app, to defeat spoofed emails).

## Catalogue

| # | Event | To | Channels | Can disable |
| --- | --- | --- | --- | --- |
| 1 | Welcome / verify email | New user | Email | No |
| 2 | Password changed | User | Email | No |
| 3 | Invited to a transaction | Counterparty | Email | No |
| 4 | Counter-offer received / terms accepted / declined | Other party | In-app, email, Telegram | Yes |
| 5 | Payment required (with deadline) | Buyer | In-app, email, Telegram | No |
| 6 | Payment reminder at 50% and 90% of window | Buyer | In-app, email | Yes |
| 7 | Deposit detected / confirmed / underpaid / overpaid | Both (seller: confirmed only) | In-app, email, Telegram | No |
| 8 | Payment secured, deliver now | Seller | In-app, email, Telegram | No |
| 9 | Item shipped / proof uploaded | Buyer | In-app, email, Telegram | Yes |
| 10 | Inspection started / ending in 24 h | Buyer | In-app, email | No |
| 11 | Buyer accepted / inspection ended | Seller | In-app, email | Yes |
| 12 | Dispute opened / evidence requested / decision made | Both | In-app, email, Telegram | No |
| 13 | Transaction on hold / hold lifted | Both | In-app, email | No |
| 14 | Payout sent (with tx hash) / refund sent | Recipient | In-app, email, Telegram | No |
| 15 | Transaction completed, rate your counterparty | Both | In-app, email | Yes |
| 16 | Transaction expired / cancelled | Both | In-app, email | Yes |
| 17 | New message in transaction chat | Other party | In-app, email (batched every 10 min), Telegram | Yes |
| 18 | Payout wallet added / removed | User | Email | Yes |
| 19 | Tier upgraded | User | In-app, email | Yes |
| 20 | Support ticket reply | User | Email | No |

## Admin alerts

Delivered in the admin console and to an admin email list; Telegram admin group optional:

- new item in the release queue;
- dispute opened;
- dispute nearing its SLA;
- high-risk deposit;
- unmatched deposit;
- payout failed;
- reconciliation mismatch;
- low gas or low hot wallet;
- chain watcher lag over 10 min;
- new admin login from a new IP.


---

# EscrowShield — 12. Website copy deck

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

The copy is original and written in the spirit of Escrow.com. The voice is calm, plain and reassuring, and every claim is true of how the platform works. Bracketed items are facts the business must supply. No statistics, licences, awards or testimonials appear until they are real.

## Voice rules

- Short sentences. Talk to "you". Say "crypto", not "digital assets".
- Name the protection concretely ("the seller is only paid after you accept"), never vaguely ("bank-grade security").
- Always mention that people approve payouts; it is the main difference from other platforms.
- Never promise outcomes the platform can't guarantee ("100% safe", "instant payouts").

## Home

| Slot | Copy |
| --- | --- |
| Hero badge | Every payout reviewed and approved by a real person |
| H1 | Buy or sell anything. Pay in crypto. Never get scammed. |
| Sub | EscrowShield holds the buyer's crypto until the seller delivers exactly what was agreed. No trust required between strangers. No chargebacks. No guesswork about where your money is. |
| CTAs | Start a transaction · See how it works |
| Promise strip | Locked until delivery — the seller is only paid after you're satisfied. · Human-approved payouts — no release or refund happens automatically. · Borderless by default — trade across countries without bank delays. · No chargebacks — once released, a payment is final for both sides. |
| How it works H2 | Five steps between a stranger and a safe deal. |
| Preview H2 | Always know exactly where your money is. |
| Preview body | Every transaction has a live timeline: deposit confirmations, delivery proof, inspection countdown and the moment our team approves your payout. Both sides see the same truth. |
| Categories H2 | If it's legal, you can escrow it. |
| Comparison H2 | Why pay through EscrowShield instead of sending crypto directly? |
| Security H2 | Built like a vault. Run by people. |
| Security body | Automation watches the blockchain. Humans decide when money moves. That combination is what keeps your funds safe. |
| Fees H2 | Simple, upfront pricing. |
| FAQ H2 | Questions, answered. |
| Final CTA | Your next deal deserves a shield. Set up a transaction in under three minutes. Invite the other party with a link. |

## How it works page

- **H1:** Escrow, explained in five steps.
- **Intro:** When you buy from someone you don't know, one of you has to trust the other first. EscrowShield removes that risk. The buyer pays us, the seller delivers, and the money moves only when the deal is done.
- **Step 1 — Agree on terms.** Either side opens a transaction with the item, the price in crypto, the inspection period and who pays the fee. The other side accepts or suggests changes.
- **Step 2 — Buyer pays EscrowShield.** The buyer sends crypto to an address made only for this transaction. We confirm it on the blockchain and tell the seller it's safe to deliver.
- **Step 3 — Seller delivers.** The seller ships the item or transfers it, then adds tracking or proof on the transaction page.
- **Step 4 — Buyer inspects.** The buyer gets the agreed number of days to check everything. Happy? Accept. Not as described? Raise an issue and the funds stay locked.
- **Step 5 — Seller gets paid.** A member of our team reviews the transaction and approves the payout. The crypto goes to the wallet the seller locked in at the start.
- **Human approval block:** Why a person, not a script? Automated escrow is only as safe as its rules. Our team checks every payout against the deposit, the delivery record and both parties' messages before a single coin moves.

## Fees page

- **H1:** Know your fee before you start.
- **Intro:** One percentage based on the size of the deal, agreed by both sides upfront. You choose who pays: the buyer, the seller, or half each.
- **Network fees:** Blockchains charge a small fee to move crypto. We show the estimate before you pay and deduct it from the amount sent, so there are no surprises.
- **Tiers:** [FEE TIERS FROM ADMIN SETTINGS]

## Security page

- **H1:** How we protect the money in escrow.
- **Custody:** Escrowed crypto is held with [CUSTODY PROVIDER], using [MPC / HSM] key protection. Each transaction gets its own deposit address and its own ledger balance.
- **People in the loop:** No payout or refund happens automatically. Every payout is checked against the deposit, the delivery record and the chat before it is approved.
- **Your account:** Your payout address is locked into each transaction when terms are agreed, so it can't be changed mid-deal.
- **Clean funds:** Every incoming payment is screened. Funds linked to sanctions, theft or illicit markets are held for review.

## Use-case page template (example: Vehicles)

- **H1:** Buy or sell a vehicle safely with crypto.
- **Sub:** Inspect the car before the seller is paid. Pay in crypto without wiring money to a stranger.
- **What to put in your terms:** make, model, year, VIN or chassis number, mileage, condition, included documents, delivery location, who pays transport.
- **Scams we stop:** fake listings that disappear after payment; "pay a deposit to hold it"; vehicles that don't match the photos.
- One-line heroes for the other categories:
  - **Domains:** Transfer the domain first. Get paid when it lands.
  - **Electronics:** Check the serial numbers before money moves.
  - **Merchandise:** Ship with tracking. Get paid on acceptance.
  - **Services:** Get paid milestone by milestone.
  - **Luxury:** Authenticity checked before payment.
  - **Digital goods:** Licence keys and files, delivered and verified.
  - **Business sales:** Hand over the website, the accounts and the revenue, safely.

## FAQ master list (CMS seed)

1. What is escrow?
2. Which cryptocurrencies can I pay with?
3. Who releases the money to the seller?
4. How long do payouts take after acceptance? [REVIEW TIME]
5. What if the item is not as described?
6. What happens if the seller never delivers?
7. What if I send the wrong coin or network?
8. What if I send too much or too little?
9. Can I cancel a transaction?
10. Who pays the fee?
11. What are network fees?
12. Do I need to verify my identity? (No: just a verified email and a password. Limits grow as you complete deals.)
13. What can't I sell on EscrowShield?
14. Can I pay in milestones?
15. How do I know the other party is real? (Check their profile: member since, completed deals, rating.)
16. Is my crypto safe while it's in escrow?
17. How do I change my payout wallet?
18. How do I report a scam or a fake EscrowShield site?

## Microcopy

- **Wrong-network warning:** Only send **[SYMBOL] on [NETWORK]**. Other coins or networks will not be credited automatically and may be lost.
- **Funded (seller):** Payment secured. The buyer's crypto is locked in escrow. You can deliver now.
- **Accepted:** Accepted. Our team is processing your payout. You'll get an email with the transaction hash when it's sent.
- **On hold:** This transaction is on hold while our team reviews it. Funds are safe. We'll message you here.
- **Never-pay-outside banner (chat):** EscrowShield will never ask you to pay anywhere other than this page.


---

# EscrowShield — 13. Legal and policy pages

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

Six legal pages are needed before launch. The outlines below set their structure; final wording must come from a lawyer in the jurisdiction where the company is registered, because EscrowShield holds customer funds.

| Page | Must cover |
| --- | --- |
| Terms of service | Who may use the service (18+, not in sanctioned countries); account rules and one account per person; the escrow service description; fees; user obligations; EscrowShield's role as a neutral holder; prohibited conduct; suspension and termination; limitation of liability; governing law [JURISDICTION]; changes to terms |
| Escrow instructions | How funds are received, held and released; that each payout and refund is decided by EscrowShield staff; inspection and acceptance rules; dispute process and that EscrowShield's decision binds both parties within the platform; timers; what happens to unclaimed or unmatched funds; network-fee handling; irreversibility of blockchain transactions |
| Privacy policy | Data collected (email, username, IP, device, wallet addresses, transaction data, chat); purposes; processors (Convex, Vercel, Resend, custody provider, AML provider); retention periods; user rights; international transfers; contact. Written to meet Nigeria's NDPA and the GDPR where EU users are served |
| AML and acceptable-use policy | Screening of incoming funds; holds and investigations; reporting obligations [per counsel]; right to refuse or reverse to source; prohibited sources of funds |
| Prohibited items | Weapons and ammunition; drugs and paraphernalia; stolen or counterfeit goods; adult content; live animals; human remains; securities and investment contracts; gambling; hacked accounts and stolen data; anything illegal where either party is |
| Cookie policy | Strictly necessary cookies (auth, security); analytics only with consent; list of cookies |

Plus a **dispute policy** page (`/disputes`) in plain language and a **responsible disclosure** note on `/security` for security researchers.


---

# EscrowShield — 14. Build plan, QA and acceptance

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

The build runs in 8 milestones, in order, each ending with a demo on staging. Money features run on testnet until Milestone 8 passes.

## Milestones

1. **Foundation:**
   - repo, Next.js + Convex wiring, custom auth (16-authentication: sign-up, verification, login, sessions, reset, admin login), three environments, CI (typecheck, lint, tests);
   - design tokens from the canvas (colours, type, radii) as Tailwind config and shadcn theme;
   - layout shells for public, `/app` and `/admin`;
   - full schema (§8) and seed data.
   - *Done when:* all three shells deploy; every auth flow and auth test in 16 passes; schema passes validation.
2. **Public website:**
   - all routes in §4, with copy from §12;
   - calculator wired to `fees.quote` and `assets.listEnabled`;
   - CMS-backed FAQ and help centre;
   - SEO metadata, sitemap.xml, robots.txt, OG images.
   - *Done when:* Lighthouse 95+ on Home, Fees and one use-case page; every page responsive at 360, 768 and 1440 px.
3. **Custody and chain layer:**
   - provider chosen (§15) and adapter built;
   - deposit-address issuing, webhooks, reconciliation cron, AML screening hook;
   - ledger posting.
   - *Done when:* a testnet deposit to a generated address reaches confirmed within 30 s of the provider event, and the ledger balances.
4. **Transactions core:**
   - creation wizard, invites, negotiation, address locking, payment screen with live confirmations;
   - delivery and inspection, accept, chat, attachments, timers, transition table.
   - *Done when:* a standard transaction runs end to end on testnet up to `accepted`.
5. **Admin money flow:**
   - release/refund queue, approval requests, payout worker, payout tracking;
   - holds, audit log, deposits and payouts modules.
   - *Done when:* release, refund and split all execute on testnet; approving the same request twice creates no second payout.
6. **Disputes, milestones, wallets:**
   - dispute workspace (user and admin side), milestone transactions;
   - saved payout wallets;
   - risk rules and tiers.
   - *Done when:* every edge case in §3 passes its test.
7. **Notifications, admin completeness, polish:**
   - all 20 emails, Telegram, admin alerts;
   - users, treasury, fees, assets, settings, CMS, support, admin team modules; reports;
   - empty, loading and error states everywhere; Framer Motion pass.
8. **Hardening and launch:**
   - penetration test and fixes; load test (500 concurrent users, 50 deposits per minute);
   - reconciliation dry run; runbooks; legal pages final;
   - production provider keys with policies; soft launch with low tier limits.

## Test plan

| Layer | What | Tool |
| --- | --- | --- |
| Unit | Fee maths, BigInt amount handling, transition table (every allowed and disallowed transition), address validation per chain, tier limit checks | Vitest |
| Backend integration | Each Convex mutation's auth and admin checks; webhook idempotency (same event twice → one deposit); approval rules (party-to-transaction blocked, expiry) | convex-test |
| Provider sandbox | Real testnet deposits and withdrawals for every enabled asset; reorg/reversal simulation where the provider supports it | Staging scripts |
| End-to-end | Happy path standard deal; milestone deal; dispute → split; underpay → top-up; expiry; cancel; admin release | Playwright |
| Security | Access control (user A cannot read user B's transaction or files); admin routes without role; CSRF/XSS on chat and CMS; rate limits | Playwright + manual pentest |
| Visual | Key pages against the canvas at three widths | Playwright screenshots |

## Launch acceptance criteria

- [ ] 20 consecutive testnet transactions across all enabled assets complete with ledger and provider balances matching to the base unit.
- [ ] No path exists in code or UI that sends funds without an approved approval request.
- [ ] Only active admins can call admin functions, verified by test.
- [ ] Every admin action appears in the audit log with actor, before/after and IP.
- [ ] Every email in §11 renders in Gmail, Outlook and Apple Mail, and carries the anti-phishing code.
- [ ] Kill switch pauses payouts within one minute.
- [ ] Legal pages reviewed by counsel and published.
- [ ] Penetration test has no open high or critical findings.


---

# EscrowShield — 15. Open decisions

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

Eight decisions block parts of the build; the first two must be settled before Milestone 3.

- [ ] **Custody provider.** Compare Fireblocks, BitGo, Cobo and Tatum (or similar) on: assets and networks needed, deposit-address-per-transaction support, webhooks, withdrawal policies, testnet, pricing, and whether they will onboard a business that does no KYC on its end users.
- [ ] **Legal review of the no-KYC model.** Confirm with counsel whether holding customer crypto without identity checks is allowed where EscrowShield is registered and where it serves users, and what licence (if any) is required. The answer may force KYC back in for some tiers or countries.
- [ ] **AML screening provider** and the risk score above which deposits are held.
- [ ] **Launch assets and networks.** Suggested: USDT (TRC20, BEP20), USDC (ERC20), BTC, ETH.
- [ ] **Fee tiers, minimum fees and the recovery fee.** These fill the `[FEE]` placeholders on the site.
- [ ] **Release review target time** shown to users (`[REVIEW TIME]`) and admin staffing hours.
- [ ] **Admin account protection.** 2FA, password re-entry and the two-admin rule are all removed, as decided. There is one admin role (super admin) with no approval limits, so one admin password can approve any payout; the IP allowlist and the audit log are the remaining safeguards. Revisit before launch.
- [ ] **Company legal name, jurisdiction and contact details** for the footer and legal pages.

The canvas designs need a few small updates to match this spec:

- remove the "Verified · Level 2" badge and the Verification menu item (replace with tier and limits);
- rename "Payout under review" to "Accepted — payout processing";
- change "KYC reviews" in the admin sidebar to "Risk & AML".
- change "Reviewer + Treasury · 2FA active" under the admin page title to "Super admin", and "1 of 2 approvals" / "Approve (1/2)" in the release queue to a single "Release";
- remove the "Payouts above 10,000 USDT need a second approver" note.


---

# EscrowShield — 16. Authentication (custom)

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

EscrowShield uses its own authentication system: email + password, email verification and server-side sessions, with no hosted auth provider and no 2FA. All credentials and sessions live in Convex. Next.js route handlers handle the browser side: cookies, redirects and bot checks. The cryptography uses small, well-reviewed libraries rather than code written from scratch.

## Design principles

- **Sessions are opaque and stored server-side.** A random token sits in an httpOnly cookie, and only its SHA-256 hash is stored, so sessions can be revoked instantly.
- **The Convex client gets short-lived JWTs.** These are minted from a valid session, last 5 minutes, and are checked by Convex as a custom JWT provider.
- **No 2FA and no extra confirmation steps.** Once signed in, users and admins act without re-entering their password. Payout wallets are usable as soon as they are saved.
- **No user enumeration.** Sign-up, login and password reset give the same response whether or not the account exists.
- **One central auth module**, so every rule lives in one place and is covered by tests.

## Libraries

| Need | Library |
| --- | --- |
| Password hashing | `@node-rs/argon2` (Argon2id), run in a Convex Node action (`"use node"`) |
| Random tokens, SHA-256, encodings | `@oslojs/crypto`, `@oslojs/encoding` |
| JWT signing and JWKS | `jose` (ES256) |
| Bot protection | Cloudflare Turnstile (sign-up, password reset, and login after 2 failures) |
| Breached-password check | Have I Been Pwned range API (k-anonymity; only the first 5 hash characters leave the server) |

## Architecture

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js /api/auth/*
    participant C as Convex HTTP actions /auth/*
    participant DB as Convex DB
    B->>N: POST /api/auth/login (email, password, turnstile)
    N->>C: forward + X-Internal-Auth secret, IP, user agent
    C->>DB: rate-limit check, load credentials
    C->>C: Argon2id verify (Node action)
    C->>DB: create session
    C-->>N: session token (raw, once)
    N-->>B: Set-Cookie __Host-es_session (httpOnly, Secure, SameSite=Lax)
    B->>N: GET /api/auth/token
    N->>C: validate session hash
    C-->>N: user id, role
    N-->>B: 5-min ES256 JWT
    B->>DB: Convex queries/mutations with Bearer JWT (customJwt provider, JWKS at /.well-known/jwks.json)
```

- **Next.js route handlers** (`/api/auth/*`, server-only):
  - set and clear cookies;
  - verify Turnstile;
  - check the `Origin` header on every POST (CSRF);
  - forward requests to Convex HTTP actions with a shared secret header (`AUTH_INTERNAL_SECRET`), passing the client IP and user agent.
- **Convex HTTP actions** (`/auth/*`) own all logic and data: they reject any call without the shared secret.
- **Convex client identity:**
  - `auth.config.ts` declares a `customJwt` provider with issuer `https://escrowshield.<tld>`, the app's JWKS URL and algorithm ES256;
  - the client uses `ConvexProviderWithAuth` with a `useAuth` hook that fetches `/api/auth/token` and refreshes before expiry;
  - server components call `fetchQuery` with a token minted on the server.
- **JWT claims:** `sub` (user ID), `sid` (session ID), `role` (`user` or `admin`), `exp` (5 min).
  - Every Convex function resolves the user from `ctx.auth.getUserIdentity()`, then re-checks that the session behind `sid` is still active, so a revoked session stops working at once and not only when the JWT expires.
- **Signing keys:** an ES256 key pair stored in environment variables. Rotate every 90 days, keeping both keys in the JWKS during the overlap.
- **Middleware:** protects `/app/*` and `/admin/*` by checking that the session cookie exists. Real validation happens on the token call.

## Session rules

| | Users | Admins |
| --- | --- | --- |
| Cookie | `__Host-es_session` | `__Host-es_admin` (separate session, separate login at `/admin/login`) |
| Idle timeout | 7 days | 30 minutes |
| Absolute lifetime | 30 days | 8 hours |
| IP allowlist | — | Optional, per admin |

- **Token rotation:** session tokens rotate on login and on password change. `lastSeenAt` updates at most once every 5 minutes to limit writes.
- **Revocation:** sessions are revoked on logout and password change. Admins can force-sign-out any user from the admin console.

## Flows

1. **Sign up:**
   - The user enters email, username, password and accepts the terms; Turnstile runs.
   - Password rules: 10–128 characters, not in the HIBP breached list, not containing the email or username.
   - The account is created as `unverified`, and a 6-digit email code (15 min, 5 attempts) is sent. The response is the same whether or not the email is already registered; an existing owner gets a "someone tried to sign up with your email" message instead.
2. **Verify email:** a correct code marks the email verified and starts a session. A verified email is required before creating or accepting a transaction.
3. **Log in:**
   - The user enters email and password.
   - Wrong credentials give one generic error.
4. **Log out:** the session is revoked server-side and the cookie cleared.
5. **Forgot password:**
   - The response is always "if an account exists, we've emailed a link".
   - The link token is 32 random bytes, stored hashed, valid for 30 minutes and single use.
   - On reset, every session is revoked and a notification email goes out.
6. **Change password:** needs the current password; all other sessions are revoked.
7. **Change email:**
   - A code is sent to the new address and an alert to the old one.
   - The change applies once the new address is verified.
8. **Admin-forced password reset:** an admin can force a reset (written reason, audited). All sessions are revoked and the user must reset by email.
9. **Admin invite:**
   - An existing admin invites by email; the link is valid for 48 h.
   - The invitee sets a password, which unlocks the admin login.

## Brute-force and abuse protection

| Control | Limit |
| --- | --- |
| Failed logins per account | 5 in 15 min, then a 15 min lock; the lock doubles each time (max 24 h); the owner is emailed on lock |
| Failed logins per IP | 20 in 15 min, then Turnstile required; 100 per hour, then a block for 1 h |
| Email codes | 5 attempts per code; 3 sends per 15 min per email |
| Password reset requests | 3 per hour per email, 10 per hour per IP |
| Sign-ups | 5 per hour per IP |

Password and token comparisons use constant-time functions.

## Data model additions (Convex)

| Table | Key fields | Indexes |
| --- | --- | --- |
| `credentials` | userId, passwordHash (Argon2id string, params embedded), passwordUpdatedAt | by_user |
| `authSessions` | userId, tokenHash, kind (user, admin), state (active, revoked), createdAt, lastSeenAt, idleExpiresAt, absoluteExpiresAt, ip, userAgent, revokedAt?, revokedReason? | by_tokenHash, by_user_state |
| `authTokens` | purpose (verify_email, reset_password, change_email, admin_invite), userId?, email, tokenHash, attempts, expiresAt, usedAt? | by_tokenHash, by_email_purpose |
| `authThrottle` | key (email:x, ip:y), failures, windowStart, lockedUntil?, lockCount | by_key |

`users` gains `emailVerifiedAt`.

## Pages

`/signup`, `/verify-email`, `/login`, `/forgot-password`, `/reset-password/[token]`, `/admin/login`, `/admin/invite/[token]`. Settings › Security covers: change password, login history, anti-phishing code.

All auth pages use the split auth layout from §4: form on the left, navy brand panel on the right.

## Emails added to §11

1. Verification code.
2. Password reset link.
3. Password changed.
4. Email change code and old-address alert.
5. Account locked after failed attempts.
6. Admin invite.

## Tests

The following are added to §14 (convex-test plus Playwright):

- **Session lifecycle:** create, idle expiry, absolute expiry, rotation, revocation stopping a still-valid JWT on the next call.
- **Account protection:**
  - no user enumeration on sign-up, login and reset (same response body and comparable timing);
  - login lockout timing;
  - reset revokes all sessions.
- **Request security:**
  - Origin/CSRF rejection;
  - Convex HTTP actions refusing calls without the internal secret;
  - admin cookie not accepted on user routes and the reverse.

The penetration test (Milestone 8) must cover authentication explicitly.
