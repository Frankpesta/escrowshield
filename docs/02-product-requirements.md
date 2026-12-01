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
