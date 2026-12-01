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
