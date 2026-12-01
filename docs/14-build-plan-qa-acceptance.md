# EscrowShield — 14. Build plan, QA and acceptance

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

The build runs in 8 milestones, in order, each ending with a demo on staging. Money features run on testnet until Milestone 8 passes.

## Milestones

1. **Foundation:**
   - repo, Next.js + Convex wiring, custom auth (16-authentication: sign-up, verification, login, sessions, reset, admin login), three environments, CI (typecheck, lint, tests);
   - design tokens from the canvas (colours, type, radii) as Tailwind config and shadcn theme;
   - layout shells for public, `/app` and `/admin`;
   - full schema (§8) and seed data.
   - *Done when:* all three shells deploy; every auth flow and auth test in 16 passes; schema passes validation.
2. **Public website:**
   - all routes in §4, with copy from §12;
   - calculator wired to `fees.quote` and `assets.listEnabled`;
   - CMS-backed FAQ and help centre;
   - SEO metadata, sitemap.xml, robots.txt, OG images.
   - *Done when:* Lighthouse 95+ on Home, Fees and one use-case page; every page responsive at 360, 768 and 1440 px.
3. **Custody and chain layer:**
   - provider chosen (§15) and adapter built;
   - deposit-address issuing, webhooks, reconciliation cron, AML screening hook;
   - ledger posting.
   - *Done when:* a testnet deposit to a generated address reaches confirmed within 30 s of the provider event, and the ledger balances.
4. **Transactions core:**
   - creation wizard, invites, negotiation, address locking, payment screen with live confirmations;
   - delivery and inspection, accept, chat, attachments, timers, transition table.
   - *Done when:* a standard transaction runs end to end on testnet up to `accepted`.
5. **Admin money flow:**
   - release/refund queue, approval requests, payout worker, payout tracking;
   - holds, audit log, deposits and payouts modules.
   - *Done when:* release, refund and split all execute on testnet; approving the same request twice creates no second payout.
6. **Disputes, milestones, wallets:**
   - dispute workspace (user and admin side), milestone transactions;
   - saved payout wallets;
   - risk rules and tiers.
   - *Done when:* every edge case in §3 passes its test.
7. **Notifications, admin completeness, polish:**
   - all 20 emails, Telegram, admin alerts;
   - users, treasury, fees, assets, settings, CMS, support, admin team modules; reports;
   - empty, loading and error states everywhere; Framer Motion pass.
8. **Hardening and launch:**
   - penetration test and fixes; load test (500 concurrent users, 50 deposits per minute);
   - reconciliation dry run; runbooks; legal pages final;
   - production provider keys with policies; soft launch with low tier limits.

## Test plan

| Layer | What | Tool |
| --- | --- | --- |
| Unit | Fee maths, BigInt amount handling, transition table (every allowed and disallowed transition), address validation per chain, tier limit checks | Vitest |
| Backend integration | Each Convex mutation's auth and admin checks; webhook idempotency (same event twice → one deposit); approval rules (party-to-transaction blocked, expiry) | convex-test |
| Provider sandbox | Real testnet deposits and withdrawals for every enabled asset; reorg/reversal simulation where the provider supports it | Staging scripts |
| End-to-end | Happy path standard deal; milestone deal; dispute → split; underpay → top-up; expiry; cancel; admin release | Playwright |
| Security | Access control (user A cannot read user B's transaction or files); admin routes without role; CSRF/XSS on chat and CMS; rate limits | Playwright + manual pentest |
| Visual | Key pages against the canvas at three widths | Playwright screenshots |

## Launch acceptance criteria

- [ ] 20 consecutive testnet transactions across all enabled assets complete with ledger and provider balances matching to the base unit.
- [ ] No path exists in code or UI that sends funds without an approved approval request.
- [ ] Only active admins can call admin functions, verified by test.
- [ ] Every admin action appears in the audit log with actor, before/after and IP.
- [ ] Every email in §11 renders in Gmail, Outlook and Apple Mail, and carries the anti-phishing code.
- [ ] Kill switch pauses payouts within one minute.
- [ ] Legal pages reviewed by counsel and published.
- [ ] Penetration test has no open high or critical findings.
