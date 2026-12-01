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
