# EscrowShield — Security review (M8)

Internal review before launch, 3 Dec 2026. It covers the code as of M7 plus the fixes below. It is **not** a substitute for the external penetration test (see `pentest-brief.md`).

## Scope and method

- Every public Convex function was listed with the guard it calls (`requireUser`, `requireKyc`, `requireParty`, `requireAdmin`). Two automated tests keep this true as code changes:
  - `tests/convex/deals.test.ts` › "KYC gate": every public deal, wallet, dispute and receipt function refuses users without approved KYC.
  - `tests/convex/admin-money.test.ts` › "admin-only access": every function in every `admin*.ts` module refuses signed-out users and KYC-approved non-admins.
- Files, XSS, rate limits, HTTP headers, cookies and CSRF, secrets, logging.

## Findings and fixes

| # | Area | Finding | Severity | Status |
|---|------|---------|----------|--------|
| 1 | Files | A user could pass the storage ID of **their own KYC document** to `account.setAvatar` (making it public) and then remove the avatar, which **deleted the KYC document**. The same ID could also be attached to several deals. | High | **Fixed.** `lib/files.ts › claimUpload`: an upload can be claimed once, within 24 h, and never if already used as an attachment, avatar or KYC document. Tests: `hardening.test.ts`. |
| 2 | Abuse | No per-user limits on deal invites (each emails an arbitrary address), invite links, counter-offers, chat, dispute evidence or upload URLs. | Medium | **Fixed.** `lib/rateLimit.ts` (e.g. 20 invites/hour, 30 chat messages/5 min). Only successful actions count. |
| 3 | Abuse | Signed-out contact-form tickets were limited per email only, and each one emailed every admin: a script could flood admin inboxes. | Medium | **Fixed.** Global cap of 100 signed-out tickets/hour; at most 20 instant alert emails per alert kind per hour (everything still reaches the console feed and daily digest). |
| 4 | Privacy | Admin views of KYC documents weren't logged (plan risk #3). | Medium | **Fixed.** `kyc.fileForAdmin` writes `kyc.view_document` to the audit log, once per admin and document per 10 minutes. |
| 5 | HTTP | No security headers: no CSP, HSTS, frame protection or `nosniff`. | Medium | **Fixed** in `next.config.ts`: CSP (self, Convex deployment, Turnstile only; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri`/`form-action 'self'`), HSTS (production), `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy, COOP, no `X-Powered-By`. |
| 6 | Build | The production build failed (pages reading the clock during prerender); nothing since M3 had been built for production. | High (launch blocker) | **Fixed.** Admin pages render inside `<Suspense>`; `pnpm build` passes. |
| 7 | UX/robustness | No route error boundaries: any failed query showed Next's bare error page. | Low | **Fixed.** `error.tsx` for `/app` and `/admin` (shell stays; auth errors offer sign-in). |

## Checked and fine

- **Access control.** All deal functions go through `requireParty` (KYC + party check); non-parties get `NOT_FOUND`, never a hint that the deal exists. Admin functions use `requireAdmin` (active admin row + admin-kind session). Admins can't act on their own or linked accounts (KYC review, payments, settlements, tiers, user status).
- **Money.** Only admin functions set `funded`, `completed` or `refunded`; each needs a tx hash and writes the audit log. Settlement destinations are copied from the locked deal, never typed. Marking paid twice is impossible (tested in M5).
- **XSS.** No `dangerouslySetInnerHTML` except JSON-LD (escapes `<`). Chat and tickets render as text. CMS content is Markdown rendered to React elements, never HTML; HTML tags and `javascript:`/`data:` links are refused on save. Emails escape every value.
- **Files.** Deal attachments: allow-list of types (no SVG/HTML), 20 MB cap, parties only. KYC files: private storage, served only to admins through an authenticated HTTP route with `no-store` and `nosniff`; EXIF is stripped in the browser before upload.
- **Auth (§16).** Argon2id, HIBP check, lockout and per-IP throttles, Turnstile, `__Host-` httpOnly SameSite=Lax cookies in production, Origin check on every auth POST, `Sec-Fetch-Site` check on token minting, 8-hour admin sessions, new-IP admin alerts, session rotation on password change. Convex auth endpoints require the shared `AUTH_INTERNAL_SECRET`.
- **Dev tools.** `devTools.*` are internal functions and refuse to run unless `APP_URL` is localhost, and only touch `@example.com` accounts.
- **Secrets.** `.env*` is git-ignored; no secrets in the repository.

## Accepted risks (decisions already made)

1. **No admin 2FA** (plan §1). Mitigations: IP allowlists (Admin team), 8-hour sessions, new-IP alerts, audit log, no keys in the system.
2. **CSP allows inline scripts.** Nonces would force every page to render dynamically. XSS defence rests on (a) React escaping and (b) never rendering raw HTML, both checked above. Revisit if Next's SRI support leaves experimental.
3. **Deal attachments are served from unguessable Convex storage URLs**, which work for anyone holding the URL. They are only given to the deal's parties. Don't put long-lived secrets in deal files. **Action:** add a line to the "Accepting a delivery" help article (Content admin) telling buyers to change any handed-over passwords once they accept.
4. **Rate-limit counters are single documents.** Fine at launch volume; high-volume keys could see write contention and would move to sharded counters.

## Still to do before launch

- External penetration test (`pentest-brief.md`).
- Load test against staging with production settings (`scripts/load-test.mjs`; pass criteria in `launch-checklist.md`).
- Legal pages from counsel (6 `[COUNSEL]` notes and the placeholders listed in `launch-checklist.md`).
