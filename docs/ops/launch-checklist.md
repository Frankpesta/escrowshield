# EscrowShield — Launch checklist

Tick every item before opening sign-ups. Items marked **(owner)** need a decision or action from the business, not engineering.

## 1. Legal and copy (owner)

- [ ] Counsel has reviewed all six legal pages (`src/content/legal.ts`: Terms, Escrow instructions, Privacy, AML, Prohibited items, Cookies) and resolved every `[COUNSEL]` note.
- [ ] Replace these placeholders everywhere they appear (search the repo for each):
  `[COMPANY LEGAL NAME]` · `[REGISTRATION NUMBER]` · `[ADDRESS]` · `[JURISDICTION]` · `[PRIVACY EMAIL]` · `[SECURITY CONTACT EMAIL]` · `[SUPPORT HOURS]` · `[RESPONSE TIME]` · `[REVIEW TIME]` · `[RECOVERY FEE]` · `[OTHER PROCESSORS]`.
- [ ] Regulatory advice on holding customer crypto in your jurisdiction (plan risk #5).
- [ ] KYC retention period agreed and stated in the Privacy Policy (NDPA/GDPR).
- [ ] Open product decisions confirmed: fee policy on refunds/splits/overpayment, how dispute losses count towards tiers, tier 3 criteria (ratings).

## 2. Production configuration

Convex (production deployment → Settings → Environment variables):
- [ ] `APP_URL` = the public site origin (https). Dev tools refuse to run once this isn't localhost.
- [ ] `AUTH_INTERNAL_SECRET` = 32+ random bytes, **same value** in the Next.js hosting environment.
- [ ] `RESEND_API_KEY`, `EMAIL_FROM` (verified domain), `SUPPORT_EMAIL`.
- [ ] `DEV_ALLOW_PLACEHOLDER_ADDRESSES` **not set**.

Next.js hosting:
- [ ] `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` (production deployment).
- [ ] `AUTH_INTERNAL_SECRET` (same as Convex).
- [ ] `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (production keys for the real domain).
- [ ] HTTPS only; the site sends HSTS. Consider submitting to the HSTS preload list once stable.

Email:
- [ ] Resend domain verified with SPF, DKIM and DMARC (`p=quarantine` or stricter). Send a test of each email type to a real inbox and check spam placement.

## 3. Platform data (Admin console)

- [ ] Run `pnpm seed` against production once, then invite the first admin (`npx convex run seed:inviteAdmin '{"email":"…"}' --prod`).
- [ ] Admin team: every admin invited with a work email; **IP allowlists** set; each admin's personal user accounts **linked**.
- [ ] Crypto assets: real company **receiving address** (and memo where required) for every enabled asset, double-checked by two people with a small test transfer each; disable anything you won't support at launch.
- [ ] Fees: schedule reviewed. Platform settings: invite expiry, payment window, overpay tolerance, tier limits.
- [ ] Admin alerts: alert email list set; daily digest on.
- [ ] Content: FAQ and help articles reviewed; no placeholder text published.

## 4. Verification

- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` pass on the release commit.
- [ ] Playwright E2E (`pnpm e2e`) passes against staging (known issue: a full-reload loop seen only under Playwright; investigate before relying on it).
- [ ] **Load test** against staging running a production build:
  `pnpm load-test --site https://staging… --convex https://….convex.cloud --concurrency 50 --duration 120`.
  Pass: worst page p95 < 800 ms, worst query p95 < 300 ms (measured from the hosting region), error rate < 0.5 %.
- [ ] Lighthouse 95+ on Home, Fees, How it works, a help article (plan M2), and layouts checked at 360 / 768 / 1440 px.
- [ ] **External penetration test** done and every high/critical finding fixed (`pentest-brief.md`).
- [ ] End-to-end dry run on production with two staff accounts and a small real amount: create → pay → confirm → deliver → accept → release → receipt; and one refund.

## 5. Operations

- [ ] Admins have read `runbooks.md`; who is on duty for each queue, and response targets agreed.
- [ ] Uptime monitoring on the home page and one Convex query; alerts to the on-duty phone.
- [ ] Convex backups/exports scheduled and one restore rehearsed.
- [ ] Support inbox monitored; `[SUPPORT HOURS]` published.
- [ ] Company wallets: who holds the keys, how many signers, where the backup is. (Outside this system, but nothing works without it.)

## 6. Go live

- [ ] Kill switch off, site banner off (or a launch notice).
- [ ] Watch the first day's queues and the Holdings page closely.
