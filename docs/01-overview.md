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
