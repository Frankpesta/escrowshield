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
