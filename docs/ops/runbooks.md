# Es-crow — Operations runbooks

For the people running the admin console. Es-crow holds **no keys**: every payment is confirmed by an admin on the block explorer, and every payout or refund is sent by an admin from the company wallet, then marked paid with its tx hash. Most incidents are therefore about people and process, not systems.

General rules:
- **Write the reason.** Every admin action asks for one; it goes into the audit log, which is the record auditors and disputes rely on.
- **Two people for money mistakes.** Anything involving a wrong amount, wrong address or a possible compromise is handled by two admins, one doing and one checking.
- **Never ask users** for passwords or to send crypto anywhere other than their deal's payment page.

---

## 1. Daily routine

1. Read the 07:00 UTC daily digest (or the console Overview). Work the queues oldest first: **Payment confirmations → Release & refunds → KYC reviews → Disputes → Support tickets**.
2. Holdings: compare each asset's "ledger balance" with the real wallet balance on the explorer. Any red **Mismatch** → runbook 5.
3. Risk & watchlist: clear or act on unresolved high-severity flags (deals with one are on hold).

## 2. Confirming a payment

1. Open the deal from Payment confirmations. Click the tx hash: it opens the explorer.
2. Check **all of**: the network matches the deal's asset; the receiving address is the one shown on the deal (not necessarily today's asset address); the tx is confirmed; the amount.
3. Enter the amount actually received.
   - Equal or above due → **funded** (overpayment above tolerance becomes an overpay refund in the queue).
   - Below due → **underpaid**; the buyer is asked to top up.
   - Not found / wrong network / wrong address → **Not found** with the reason. If the buyer sent to a wrong network, follow the recovery policy in the Terms; never promise recovery.
4. If the hash was already used on another deal, the system refuses it. Treat a reused hash as possible fraud: put the deal on hold and check Risk.

## 3. Sending a payout or refund

1. Release & refunds → **Prepare** (the destination comes from the locked deal; you can't type one).
2. Send from the company wallet **exactly** the prepared amount to **exactly** the shown address and memo. Copy-paste, then compare the first 6 and last 6 characters with a second person.
3. **Mark paid** with the tx hash. The deal completes and both parties get a receipt.
4. Sent the wrong amount or to the wrong address? Don't mark paid. Go to runbook 6.

## 4. Kill switch (Platform settings)

- **Pause new deals:** no new deals can be sent or accepted; deals in progress continue. Use when you need breathing room (queue backlog, suspected abuse wave).
- **Maintenance mode:** all deal actions freeze; admins can still work every queue. Use for incidents that could cause wrong money movement (compromise, data error, Convex incident).
- Users see a banner either way. Turn it off as soon as the cause is fixed and post a site banner explaining what happened if users were affected.

## 5. Holdings mismatch

1. Turn on **Pause new deals**.
2. Holdings shows which asset. Compare: total received (ledger) vs. explorer inflows; total paid out vs. explorer outflows; pending settlements not yet marked paid.
3. Common causes: a payout sent but not marked paid (mark it); a payment confirmed with a wrong amount (Transactions → note + ask a second admin); an outside transfer to or from the wallet (record why in a deal note or the audit log).
4. Unexplained difference → treat as runbook 7 (possible compromise).

## 6. Wrong payout or refund

1. **Maintenance mode** on. Don't mark the settlement paid.
2. Record exactly what was sent (tx hash, amount, address) in the deal's internal notes.
3. If funds went to a third party's address, they're very likely unrecoverable; contact the receiving exchange only if the address is a known exchange deposit address.
4. Send the correct payout from company funds if the business decides to (owner's decision), then mark paid with the correct hash and note both hashes.
5. Post-incident: why did the copy-paste check fail? Update this runbook.

## 7. Suspected admin account compromise

Signs: an "Admin sign-in from a new IP" alert nobody recognises; actions in the audit log nobody made.
1. Another admin: Admin team → **Deactivate** the account (signs it out at once). Turn on **Maintenance mode**.
2. Audit log → filter by that admin. List every action since the suspicious sign-in: payments confirmed, settlements prepared or marked paid, KYC approved, tiers changed, receiving addresses changed (Crypto assets).
3. **Receiving addresses:** if any was changed, change it back now and check whether buyers paid the attacker's address (deals in "awaiting payment" show the address they were given).
4. Reverse false confirmations by putting the deals on hold and contacting the parties. Remember: no funds can be moved through the system; the risk is users being misled.
5. Reset the admin's password, set an IP allowlist, reactivate only once the cause is understood.

## 8. Price feed down

The cron refreshes prices every minute from Coinbase, falling back to Kraken. If both fail for 5 minutes, quotes are refused ("price feed down") so nobody pays at a stale rate.
1. Check the Convex dashboard logs for `prices.refresh` errors.
2. If one exchange changed its API, the other keeps working. If both are down, wait; payments resume automatically. Post a site banner if it lasts more than 30 minutes.

## 9. Email not arriving

1. Convex dashboard → Logs, filter on `email:send`: failed sends show the recipient and the Resend error. Check `RESEND_API_KEY` and `EMAIL_FROM` with `npx convex env list`.
2. Check the Resend dashboard (domain verification, SPF/DKIM, suppression list).
3. Users can still see every notification in the app; codes for sign-up and password reset can be re-sent from those pages.

## 10. Convex or hosting incident

1. Check status.convex.dev and the hosting provider's status page.
2. Users see errors with a "Try again" button; nothing is lost: deals are in Convex and money is in the company wallet.
3. When service returns, work the queues and check Holdings (runbook 5).

## 11. Data requests (privacy)

- **Access request:** export the user's data from Users (record) and Transactions; include KYC details but send documents only through a secure channel.
- **Deletion request:** the user can close their account in Settings once no deal is in progress. KYC records and completed deals are kept for the legal retention period in the Privacy Policy; delete them only when that period ends and log it.
- Every admin view of a KYC document is in the audit log (`kyc.view_document`).

## 12. Releasing a new version

1. `pnpm typecheck && pnpm lint && pnpm test && pnpm build` must pass.
2. Deploy Convex functions (`npx convex deploy`), then the Next.js site.
3. Smoke test: sign in, open a deal, the admin Overview, and one public page; check the browser console for CSP errors.
