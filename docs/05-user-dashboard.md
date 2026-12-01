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
