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
