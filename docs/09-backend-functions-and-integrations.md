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
