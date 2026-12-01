# EscrowShield — 3. Transaction lifecycle

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

A transaction moves through 18 statuses. Only an admin action can take it into Payout processing, Refund processing or Completed.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> pending_acceptance: invite sent
    pending_acceptance --> negotiating: counter-offer
    negotiating --> pending_acceptance: revised terms
    pending_acceptance --> awaiting_payment: both accept (addresses lock)
    pending_acceptance --> expired: invite times out
    awaiting_payment --> payment_confirming: deposit seen
    awaiting_payment --> cancelled: cancelled before payment
    awaiting_payment --> expired: payment window ends
    payment_confirming --> underpaid: below amount due
    underpaid --> payment_confirming: top-up
    payment_confirming --> funded: confirmations reached
    funded --> in_delivery: seller ships / uploads proof
    in_delivery --> inspection: receipt confirmed
    inspection --> accepted: buyer accepts or timer ends
    funded --> disputed
    in_delivery --> disputed
    inspection --> disputed
    accepted --> payout_processing: ADMIN APPROVES RELEASE
    disputed --> payout_processing: ADMIN: release / split
    disputed --> refund_processing: ADMIN: refund / split
    funded --> refund_processing: ADMIN: refund (cancel / no-show)
    payout_processing --> completed: payout confirmed
    refund_processing --> refunded: refund confirmed
    completed --> [*]
    refunded --> [*]
```

`on_hold` can be applied by an admin to any funded state and lifted only by an admin. No transition into `payout_processing` or `refund_processing` happens without an admin approval.

The path runs left to right, then back, then down. Only the two highlighted steps move money, and each starts only after an admin approves.

## Statuses

| Status (code) | Label shown to users | Entered when | Who acts next |
| --- | --- | --- | --- |
| `draft` | Draft | Creator saves without sending | Creator |
| `pending_acceptance` | Waiting for the other party | Creator sends the invite | Counterparty |
| `negotiating` | Counter-offer received | A party edits terms before accepting | The other party |
| `awaiting_payment` | Awaiting payment | Both parties accept; addresses lock; deposit address issued | Buyer |
| `payment_confirming` | Payment detected, confirming | A deposit is seen on-chain below the required confirmations | System |
| `underpaid` | Partly paid | Confirmed deposits are below the amount due | Buyer (top up) |
| `funded` | Payment secured | Confirmed deposits reach the amount due | Seller |
| `in_delivery` | Shipped / delivered by seller | Seller marks shipped or uploads transfer proof | Buyer |
| `inspection` | Inspection period | Buyer confirms receipt, or the seller marks delivery complete | Buyer |
| `accepted` | Accepted, payout processing | Buyer accepts, or the inspection period ends with no dispute | Admin |
| `disputed` | In dispute | Buyer or seller opens a dispute after funding | Admin |
| `on_hold` | On hold | Admin places a hold (risk flag, investigation) | Admin |
| `payout_processing` | Payout sent | Admin approves release; payout broadcast | System |
| `refund_processing` | Refund sent | Admin approves refund; refund broadcast | System |
| `completed` | Completed | Payout transaction confirmed on-chain | — |
| `refunded` | Refunded | Refund transaction confirmed on-chain | — |
| `cancelled` / `expired` | Cancelled / Expired | Cancelled before payment, or the payment window ran out with nothing received | — |

A split decision in a dispute sends a payout and a refund together. The transaction is `completed` once both confirm, with resolution `split`.

## Standard transaction, step by step

1. **Create.** Buyer or seller enters: title, category, description, attachments, asset and network, price, inspection period, who pays the fee, delivery method (shipping, digital transfer, in person, service) and the counterparty's email or username.
2. **Invite.** The counterparty gets an email with a secure link. Someone without an account signs up from the link and lands on the transaction.
3. **Review and accept.** The counterparty accepts, rejects or proposes changes. Each counter-offer creates a new terms version; the history is kept. Accepting asks the seller for a payout address and the buyer for a refund address.
4. **Lock.** Terms, fees and both addresses are frozen. A unique deposit address is issued through the custody provider and the payment window starts.
5. **Pay.** The buyer sends crypto. The chain watcher reports each deposit; the page shows the confirmation count live.
6. **Funded.** The seller is told it is safe to deliver.
7. **Deliver.** Shipping: carrier plus tracking number. Digital: proof such as a domain push, credentials handover or files. Services: deliverable upload.
8. **Inspect.** The buyer confirms receipt; the inspection countdown starts.
9. **Accept or dispute.** The buyer clicks Accept, or opens a dispute with a reason and evidence.
10. **Release.** The transaction appears in the admin release queue. An admin checks it and approves. The payout is broadcast.
11. **Complete.** On confirmation both parties get a receipt and are asked to rate each other.

## Milestone transactions

- Created with 2 to 20 milestones, each with a title, deliverable description, amount and due date.
- Milestones are funded one at a time by default. An option lets the buyer fund all milestones up front.
- Each milestone follows payment → delivery → inspection → accepted → admin release on its own. The transaction completes when every milestone is completed or refunded.
- A dispute applies to one milestone and freezes only that milestone's funds.

## Timers (all admin-configurable)

| Timer | Default | What happens when it ends |
| --- | --- | --- |
| Invite response | 7 days | Transaction moves to `expired` |
| Payment window | 72 hours | No deposit: `expired`. Partial deposit: admin refund queue |
| Seller delivery window | Set at creation, default 7 days | Buyer can cancel; goes to the admin refund queue |
| Inspection period | 1–30 days, default 3 | Moves to `accepted` (release queue) |
| Dispute response | 72 hours per side | Admin can decide on the evidence so far |

Reminders go out at 50% and 90% of each timer.

## Edge cases and rules

| Case | Handling |
| --- | --- |
| Underpayment | Status `underpaid`; buyer asked to top up the difference to the same address before the window ends. Otherwise admin refunds what was received, less network fees. |
| Overpayment (above tolerance, default 0.5%) | The transaction proceeds; the excess is added to the buyer's refund on settlement. Admin sees it flagged. |
| Payment after expiry | Credited as an unmatched deposit; appears in the admin queue for a manual refund. |
| Wrong token on the right chain | Unmatched deposit; admin recovery with an optional recovery fee. |
| Wrong network | Usually unrecoverable unless the address is controlled on that network; support ticket; admin decides. |
| Chain reorganisation | Funds count only after the configured confirmations. A deposit that disappears moves the status back and alerts admin. |
| Payout fails | Status stays `payout_processing` with a failed flag; admin can retry. A payout is never retried automatically. |
| Seller never delivers | Buyer cancels after the delivery window; admin refund. |
| Both parties want to cancel after funding | Mutual cancel request; admin refund. |
| Account banned mid-transaction | The transaction goes `on_hold`; admin decides each case. |
| Asset disabled mid-transaction | Existing transactions continue; only new transactions are blocked. |
