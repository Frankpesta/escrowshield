# EscrowShield — 15. Open decisions

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

Eight decisions block parts of the build; the first two must be settled before Milestone 3.

- [ ] **Custody provider.** Compare Fireblocks, BitGo, Cobo and Tatum (or similar) on: assets and networks needed, deposit-address-per-transaction support, webhooks, withdrawal policies, testnet, pricing, and whether they will onboard a business that does no KYC on its end users.
- [ ] **Legal review of the no-KYC model.** Confirm with counsel whether holding customer crypto without identity checks is allowed where EscrowShield is registered and where it serves users, and what licence (if any) is required. The answer may force KYC back in for some tiers or countries.
- [ ] **AML screening provider** and the risk score above which deposits are held.
- [ ] **Launch assets and networks.** Suggested: USDT (TRC20, BEP20), USDC (ERC20), BTC, ETH.
- [ ] **Fee tiers, minimum fees and the recovery fee.** These fill the `[FEE]` placeholders on the site.
- [ ] **Release review target time** shown to users (`[REVIEW TIME]`) and admin staffing hours.
- [ ] **Admin account protection.** 2FA, password re-entry and the two-admin rule are all removed, as decided. There is one admin role (super admin) with no approval limits, so one admin password can approve any payout; the IP allowlist and the audit log are the remaining safeguards. Revisit before launch.
- [ ] **Company legal name, jurisdiction and contact details** for the footer and legal pages.

The canvas designs need a few small updates to match this spec:

- remove the "Verified · Level 2" badge and the Verification menu item (replace with tier and limits);
- rename "Payout under review" to "Accepted — payout processing";
- change "KYC reviews" in the admin sidebar to "Risk & AML".
- change "Reviewer + Treasury · 2FA active" under the admin page title to "Super admin", and "1 of 2 approvals" / "Approve (1/2)" in the release queue to a single "Release";
- remove the "Payouts above 10,000 USDT need a second approver" note.
