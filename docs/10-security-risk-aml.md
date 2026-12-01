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
