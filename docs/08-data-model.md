# EscrowShield — 8. Data model

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

The Convex schema has 32 tables (28 below plus 4 auth tables in 16-authentication). Crypto amounts are always stored as strings of integer base units (e.g. USDT with 6 decimals: `"9849000000"`) and handled with BigInt; display formatting happens only in the UI. Every table has Convex's `_id` and `_creationTime`; `updatedAt` is added where rows change.

## Accounts

| Table | Key fields | Indexes |
| --- | --- | --- |
| `users` | email, emailVerifiedAt?, username, displayName, avatarStorageId, country?, bio?, status (active, suspended, banned), tier (1–4), riskScore, completedCount, ratingAvg, ratingCount, telegramChatId?, antiPhishingCode, createdAt | by_email, by_username, by_status |
| `admins` | userId, active, ipAllowlist[], invitedBy, createdAt (every admin is a super admin) | by_userId |
| `payoutWallets` | userId, assetKey, address, memo?, label, status (active, removed) | by_user, by_user_asset, by_address |
| `sessionsLog` | userId, event (login, logout, password_reset, failed_login), ip, country, userAgent, at | by_user_at |
| `notificationPrefs` | userId, map of eventKey → {inApp, email, telegram} | by_user |

## Transactions

| Table | Key fields | Indexes |
| --- | --- | --- |
| `transactions` | ref (ES-xxxxx), type (standard, milestone), status, title, category, creatorId, buyerId?, sellerId?, inviteEmail?, inviteTokenHash?, assetKey, amount, feePayer, feeAmount, buyerFee, sellerFee, currentTermsVersion, deliveryMethod, deliveryWindowDays, inspectionDays, sellerPayoutAddress?, buyerRefundAddress?, depositAddress?, depositAddressProviderId?, amountReceived, paymentDeadline?, inspectionEndsAt?, holdReason?, resolution?, flags[], updatedAt | by_ref, by_status, by_buyer_status, by_seller_status, by_creator, by_depositAddress, by_inviteTokenHash |
| `termsVersions` | txId, version, proposedBy, snapshot (title, description, amount, fees, inspection, delivery, milestones), status (proposed, accepted, superseded, declined), at | by_tx_version |
| `milestones` | txId, index, title, deliverable, amount, dueDate, status (same codes as transactions), depositAddress?, amountReceived, inspectionEndsAt?, feeAmount | by_tx_index, by_status, by_depositAddress |
| `attachments` | txId, uploaderId, storageId, fileName, mime, size, purpose (terms, delivery_proof, evidence, chat) | by_tx_purpose |
| `deliveries` | txId, milestoneId?, method, carrier?, trackingNumber?, trackingUrl?, notes, proofAttachmentIds[], markedAt, receivedAt? | by_tx |
| `txEvents` | txId, milestoneId?, type, fromStatus?, toStatus?, actorType (user, admin, system), actorId?, data, at | by_tx_at |
| `messages` | txId, senderId, senderType (user, admin, system), body, attachmentIds[], readBy[], at | by_tx_at |
| `ratings` | txId, fromUserId, toUserId, stars (1–5), comment?, at | by_toUser, by_tx_from |
| `disputes` | txId, milestoneId?, openedBy, reason (not_received, not_as_described, damaged, other), description, status (open, awaiting_buyer, awaiting_seller, deciding, resolved), outcome? (release, refund, split), splitSellerAmount?, splitBuyerAmount?, publicReason?, internalReason?, decidedBy?, responseDeadline, resolvedAt? | by_status, by_tx |
| `disputeEvidence` | disputeId, submittedBy, text, attachmentIds[], at | by_dispute |

## Money

| Table | Key fields | Indexes |
| --- | --- | --- |
| `assets` | key (e.g. USDT_TRON), symbol, network, decimals, providerAssetId, enabled, depositEnabled, payoutEnabled, minAmount, maxAmount, confirmations, overpayTolerancePct, explorerTxUrl, explorerAddressUrl, addressRegex, memoRequired, sortOrder | by_key, by_enabled |
| `feeTiers` | assetFamily (stable, btc, eth, …), fromUsd, toUsd?, pct, minFee, effectiveFrom | by_family_effective |
| `deposits` | txId?, milestoneId?, assetKey, address, providerDepositId, txHash, fromAddress, amount, confirmations, status (confirming, confirmed, reversed, unmatched, recovered, refunded), amlScore?, amlResult?, seenAt, confirmedAt? | by_providerId, by_tx, by_status, by_txHash |
| `approvalRequests` | kind (release, refund, split_release, split_refund, recovery, sweep), txId?, milestoneId?, depositId?, assetKey, amount, networkFeeEstimate, destination, reason, createdBy, approvedBy?, approvedAt?, approverIp?, status (pending, approved, rejected, expired, executed, failed), expiresAt | by_status, by_tx, by_createdBy |
| `payouts` | approvalRequestId (unique), kind (payout, refund, recovery), txId?, assetKey, amount, networkFee?, destination, providerWithdrawalId, idempotencyKey, txHash?, status (queued, broadcast, confirmed, failed), error?, at | by_approvalRequest, by_status, by_tx |
| `ledgerEntries` | journalId, account, assetKey, debit, credit, refType, refId, at | by_account_asset, by_journal |
| `webhookEvents` | provider, eventId (unique), type, payload, processedAt?, error? | by_eventId |
| `riskEvents` | userId?, txId?, rule, severity, details, resolvedBy?, at | by_tx, by_user, by_unresolved |

## Platform

| Table | Key fields | Indexes |
| --- | --- | --- |
| `settings` | key, value (timers, thresholds, tier limits, maintenance flags, network status) | by_key |
| `notifications` | userId, type, title, body, link, txId?, readAt?, at | by_user_read_at |
| `contentItems` | kind (faq, help_article, help_category, blog_post, banner, usecase_faq), slug, title, body, seoTitle, seoDescription, category?, status (draft, published), order, updatedBy, publishedAt | by_kind_slug, by_kind_status; search index on title + body |
| `supportTickets` | userId?, email, topic, txRef?, message, status (open, pending, closed), assignedTo?, replies[] | by_status, by_user |
| `auditLog` | actorType, actorId, action, entityType, entityId, before?, after?, ip?, at | by_entity, by_actor_at, by_at |

## Integrity rules enforced in code

- `payouts.approvalRequestId` is unique: a mutation checks the index before inserting, inside the same transaction.
- `webhookEvents.eventId` is unique, which makes webhook processing idempotent.
- A transaction's `sellerPayoutAddress` and `buyerRefundAddress` cannot change after `awaiting_payment`; the mutation rejects any attempt.
- `auditLog` and `ledgerEntries` have insert-only mutations; no update or delete function exists for them.
