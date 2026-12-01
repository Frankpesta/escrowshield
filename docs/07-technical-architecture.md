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
