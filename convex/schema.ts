import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Es-crow schema (docs/IMPLEMENTATION-PLAN.md v2).
 * Crypto amounts: strings of integer base units (BigInt in code).
 * USD amounts: integer cents (number).
 */

export const txStatus = v.union(
  v.literal("draft"),
  v.literal("pending_acceptance"),
  v.literal("negotiating"),
  v.literal("awaiting_payment"),
  v.literal("payment_submitted"),
  v.literal("underpaid"),
  v.literal("funded"),
  v.literal("delivered"),
  v.literal("accepted"),
  v.literal("disputed"),
  v.literal("on_hold"),
  v.literal("completed"),
  v.literal("refunded"),
  v.literal("cancelled"),
  v.literal("expired"),
);

export const category = v.union(
  v.literal("domains"),
  v.literal("digital_goods"),
  v.literal("online_business"),
  v.literal("crypto_swap"),
);

export const kycStatus = v.union(
  v.literal("none"),
  v.literal("pending"),
  v.literal("approved"),
  v.literal("rejected"),
);

const actorType = v.union(v.literal("user"), v.literal("admin"), v.literal("system"));

export default defineSchema({
  // ───────────────────────── Accounts ─────────────────────────
  users: defineTable({
    email: v.string(), // lower-cased
    emailVerifiedAt: v.optional(v.number()),
    username: v.string(), // lower-cased, unique
    displayName: v.optional(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    country: v.optional(v.string()),
    bio: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("suspended"), v.literal("banned")),
    tier: v.number(), // 0 = no KYC yet, 1–4
    /** Tier 4 only: limits set by an admin after review (USD, whole dollars). */
    customLimits: v.optional(v.object({ perTx: v.number(), held: v.number(), monthly: v.number() })),
    /** Disputes decided against this user (blocks the automatic move to tier 2). */
    disputesLost: v.optional(v.number()),
    riskScore: v.number(),
    completedCount: v.number(),
    ratingAvg: v.number(),
    ratingCount: v.number(),
    antiPhishingCode: v.optional(v.string()),
    usernameChangedAt: v.optional(v.number()),
    kycStatus,
    kycApprovedAt: v.optional(v.number()),
    isAdminAccount: v.boolean(),
    deletedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_username", ["username"])
    .index("by_status", ["status"])
    .index("by_kycStatus", ["kycStatus"]),

  admins: defineTable({
    userId: v.id("users"),
    active: v.boolean(),
    ipAllowlist: v.array(v.string()),
    linkedUserIds: v.array(v.id("users")), // personal accounts this admin owns
    invitedBy: v.optional(v.id("users")),
    createdAt: v.number(),
  }).index("by_userId", ["userId"]),

  sessionsLog: defineTable({
    userId: v.id("users"),
    event: v.union(
      v.literal("login"),
      v.literal("logout"),
      v.literal("password_reset"),
      v.literal("password_change"),
      v.literal("failed_login"),
      v.literal("locked"),
    ),
    ip: v.optional(v.string()),
    country: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    deviceId: v.optional(v.string()),
    at: v.number(),
  }).index("by_user_at", ["userId", "at"]),

  notificationPrefs: defineTable({
    userId: v.id("users"),
    prefs: v.record(v.string(), v.object({ inApp: v.boolean(), email: v.boolean() })),
  }).index("by_user", ["userId"]),

  kycSubmissions: defineTable({
    userId: v.id("users"),
    legalName: v.string(),
    dateOfBirth: v.string(), // YYYY-MM-DD
    country: v.string(),
    addressLine: v.string(),
    city: v.string(),
    postalCode: v.optional(v.string()),
    idType: v.union(v.literal("passport"), v.literal("national_id"), v.literal("drivers_licence")),
    idFrontId: v.id("_storage"),
    idBackId: v.optional(v.id("_storage")),
    proofOfAddressId: v.id("_storage"),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    rejectionReason: v.optional(v.string()),
    submittedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_status", ["status"]),

  payoutWallets: defineTable({
    userId: v.id("users"),
    assetKey: v.string(),
    address: v.string(),
    memo: v.optional(v.string()),
    label: v.string(),
    status: v.union(v.literal("active"), v.literal("removed")),
  })
    .index("by_user", ["userId"])
    .index("by_user_asset", ["userId", "assetKey"])
    .index("by_address", ["address"]),

  // ───────────────────────── Auth (§16) ─────────────────────────
  credentials: defineTable({
    userId: v.id("users"),
    passwordHash: v.string(),
    passwordUpdatedAt: v.number(),
  }).index("by_user", ["userId"]),

  authSessions: defineTable({
    userId: v.id("users"),
    tokenHash: v.string(),
    kind: v.union(v.literal("user"), v.literal("admin")),
    state: v.union(v.literal("active"), v.literal("revoked")),
    createdAt: v.number(),
    lastSeenAt: v.number(),
    idleExpiresAt: v.number(),
    absoluteExpiresAt: v.number(),
    ip: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    deviceId: v.optional(v.string()),
    revokedAt: v.optional(v.number()),
    revokedReason: v.optional(v.string()),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_user_state", ["userId", "state"]),

  authTokens: defineTable({
    purpose: v.union(
      v.literal("verify_email"),
      v.literal("reset_password"),
      v.literal("change_email"),
      v.literal("admin_invite"),
    ),
    userId: v.optional(v.id("users")),
    email: v.string(),
    tokenHash: v.string(),
    attempts: v.number(),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_email_purpose", ["email", "purpose"]),

  authThrottle: defineTable({
    key: v.string(), // e.g. "login:email:x", "login:ip:y", "signup:ip:y"
    failures: v.number(),
    windowStart: v.number(),
    lockedUntil: v.optional(v.number()),
    lockCount: v.number(),
  }).index("by_key", ["key"]),

  // ───────────────────────── Transactions ─────────────────────────
  transactions: defineTable({
    ref: v.string(), // ES-XXXXX
    status: txStatus,
    title: v.string(),
    category,
    description: v.string(),
    creatorId: v.id("users"),
    creatorRole: v.union(v.literal("buyer"), v.literal("seller")),
    buyerId: v.optional(v.id("users")),
    sellerId: v.optional(v.id("users")),
    inviteEmail: v.optional(v.string()),
    inviteUsername: v.optional(v.string()), // invite by username (draft target)
    inviteMessage: v.optional(v.string()),
    inviteTokenHash: v.optional(v.string()),
    inviteExpiresAt: v.optional(v.number()),
    // Pricing (USD) and settlement asset
    priceUsdCents: v.number(),
    assetKey: v.string(),
    feePayer: v.union(v.literal("buyer"), v.literal("seller"), v.literal("split")),
    feeUsdCents: v.number(),
    buyerFeeUsdCents: v.number(),
    sellerFeeUsdCents: v.number(),
    currentTermsVersion: v.number(),
    /** When both sides agreed the terms (counts toward monthly volume limits). */
    lockedAt: v.optional(v.number()),
    deliveryWindowDays: v.number(),
    deliveryDeadline: v.optional(v.number()),
    swapDetails: v.optional(
      v.object({
        /** The swap coin as a platform asset (two-sided swaps, money model v3). */
        assetKey: v.optional(v.string()),
        assetSymbol: v.string(),
        network: v.string(),
        amount: v.string(), // human decimal string agreed in terms
        /** Legacy: before two-sided swaps the seller sent straight to the buyer. */
        buyerReceivingAddress: v.optional(v.string()),
      }),
    ),
    /**
     * Two-sided swap: the seller's deposit of the swap coin into escrow. Set when terms lock;
     * an admin confirms each reported transfer. The deal moves on once `received >= amountDue`.
     */
    sellerDeposit: v.optional(
      v.object({
        assetKey: v.string(),
        receivingAddress: v.string(),
        receivingMemo: v.optional(v.string()),
        amountDue: v.string(), // base units
        received: v.string(), // base units, confirmed so far
        txHashes: v.array(v.string()), // confirmed transfers
        pendingTxHash: v.optional(v.string()), // reported, waiting for an admin
        submittedAt: v.optional(v.number()),
        confirmedAt: v.optional(v.number()),
      }),
    ),
    // Locked addresses
    sellerPayoutAddress: v.optional(v.string()),
    sellerPayoutMemo: v.optional(v.string()),
    buyerRefundAddress: v.optional(v.string()),
    buyerRefundMemo: v.optional(v.string()),
    // Payment
    receivingAddress: v.optional(v.string()),
    receivingMemo: v.optional(v.string()),
    paymentDeadline: v.optional(v.number()),
    quote: v.optional(
      v.object({
        usdPerUnit: v.string(), // decimal string
        amountDue: v.string(), // base units
        createdAt: v.number(),
        expiresAt: v.number(),
      }),
    ),
    paymentSubmittedAt: v.optional(v.number()),
    paymentTxHash: v.optional(v.string()),
    amountReceived: v.optional(v.string()), // base units, set by admin
    // Settlement
    payoutTxHash: v.optional(v.string()),
    payoutAmount: v.optional(v.string()),
    refundTxHash: v.optional(v.string()),
    refundAmount: v.optional(v.string()),
    statusBeforeHold: v.optional(txStatus),
    holdReason: v.optional(v.string()),
    resolution: v.optional(v.union(v.literal("release"), v.literal("refund"), v.literal("split"))),
    cancelRequest: v.optional(v.object({ by: v.id("users"), at: v.number(), reason: v.string() })),
    refundDue: v.boolean(),
    flags: v.array(v.string()),
    updatedAt: v.number(),
  })
    .index("by_ref", ["ref"])
    .index("by_status", ["status"])
    .index("by_buyer_status", ["buyerId", "status"])
    .index("by_seller_status", ["sellerId", "status"])
    .index("by_creator", ["creatorId"])
    .index("by_inviteTokenHash", ["inviteTokenHash"])
    .index("by_inviteEmail", ["inviteEmail"])
    .index("by_paymentTxHash", ["paymentTxHash"])
    .index("by_asset", ["assetKey"])
    .index("by_sellerDepositPending", ["sellerDeposit.pendingTxHash"])
    .searchIndex("search_title", { searchField: "title", filterFields: ["status"] }),

  termsVersions: defineTable({
    txId: v.id("transactions"),
    version: v.number(),
    proposedBy: v.id("users"),
    snapshot: v.object({
      title: v.string(),
      description: v.string(),
      category,
      priceUsdCents: v.number(),
      assetKey: v.string(),
      feePayer: v.union(v.literal("buyer"), v.literal("seller"), v.literal("split")),
      deliveryWindowDays: v.number(),
      swapDetails: v.optional(
        v.object({
          assetKey: v.optional(v.string()),
          assetSymbol: v.string(),
          network: v.string(),
          amount: v.string(),
          buyerReceivingAddress: v.optional(v.string()),
        }),
      ),
    }),
    message: v.optional(v.string()),
    status: v.union(
      v.literal("proposed"),
      v.literal("accepted"),
      v.literal("superseded"),
      v.literal("declined"),
    ),
    at: v.number(),
  }).index("by_tx_version", ["txId", "version"]),

  attachments: defineTable({
    txId: v.id("transactions"),
    uploaderId: v.id("users"),
    storageId: v.id("_storage"),
    fileName: v.string(),
    mime: v.string(),
    size: v.number(),
    purpose: v.union(
      v.literal("terms"),
      v.literal("delivery_proof"),
      v.literal("evidence"),
      v.literal("chat"),
    ),
    at: v.number(),
  })
    .index("by_tx_purpose", ["txId", "purpose"])
    .index("by_storageId", ["storageId"]),

  deliveries: defineTable({
    txId: v.id("transactions"),
    method: v.union(
      v.literal("file"),
      v.literal("domain_push"),
      v.literal("credentials"),
      v.literal("crypto_sent"),
      v.literal("other"),
    ),
    notes: v.string(),
    txHash: v.optional(v.string()), // crypto swap: seller's on-chain send
    proofAttachmentIds: v.array(v.id("attachments")),
    markedAt: v.number(),
  }).index("by_tx", ["txId"]),

  txEvents: defineTable({
    txId: v.id("transactions"),
    type: v.string(),
    fromStatus: v.optional(txStatus),
    toStatus: v.optional(txStatus),
    actorType,
    actorId: v.optional(v.id("users")),
    data: v.optional(v.any()),
    at: v.number(),
  }).index("by_tx_at", ["txId", "at"]),

  messages: defineTable({
    txId: v.id("transactions"),
    senderId: v.optional(v.id("users")),
    senderType: actorType,
    body: v.string(),
    attachmentIds: v.array(v.id("attachments")),
    readBy: v.array(v.id("users")),
    at: v.number(),
  }).index("by_tx_at", ["txId", "at"]),

  ratings: defineTable({
    txId: v.id("transactions"),
    fromUserId: v.id("users"),
    toUserId: v.id("users"),
    stars: v.number(),
    comment: v.optional(v.string()),
    at: v.number(),
  })
    .index("by_toUser", ["toUserId"])
    .index("by_tx_from", ["txId", "fromUserId"]),

  disputes: defineTable({
    txId: v.id("transactions"),
    openedBy: v.id("users"),
    reason: v.union(
      v.literal("not_received"),
      v.literal("not_as_described"),
      v.literal("access_revoked"),
      v.literal("other"),
    ),
    description: v.string(),
    status: v.union(
      v.literal("open"),
      v.literal("awaiting_buyer"),
      v.literal("awaiting_seller"),
      v.literal("deciding"),
      v.literal("resolved"),
    ),
    outcome: v.optional(v.union(v.literal("release"), v.literal("refund"), v.literal("split"))),
    splitSellerAmount: v.optional(v.string()),
    splitBuyerAmount: v.optional(v.string()),
    publicReason: v.optional(v.string()),
    internalReason: v.optional(v.string()),
    decidedBy: v.optional(v.id("users")),
    responseDeadline: v.optional(v.number()),
    resolvedAt: v.optional(v.number()),
    openedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_tx", ["txId"]),

  disputeEvidence: defineTable({
    disputeId: v.id("disputes"),
    submittedBy: v.id("users"),
    submitterType: actorType,
    text: v.string(),
    attachmentIds: v.array(v.id("attachments")),
    at: v.number(),
  }).index("by_dispute", ["disputeId"]),

  // ───────────────────────── Money ─────────────────────────
  assets: defineTable({
    key: v.string(), // e.g. USDT_TRON
    symbol: v.string(),
    name: v.string(),
    network: v.string(), // display name, e.g. "Tron (TRC20)"
    decimals: v.number(),
    coingeckoId: v.string(),
    enabled: v.boolean(),
    receivingAddress: v.string(), // admin-set company address
    receivingMemo: v.optional(v.string()),
    memoRequired: v.boolean(),
    minUsdCents: v.number(),
    maxUsdCents: v.number(),
    explorerTxUrl: v.string(), // contains {hash}
    explorerAddressUrl: v.string(), // contains {address}
    /** Withdrawal limits in base units (money model v3). Unset = no limit on that side. */
    withdrawMinUnits: v.optional(v.string()),
    withdrawMaxUnits: v.optional(v.string()),
    addressRegex: v.string(),
    /** Tx hash format; when absent, EVM-style or 64-hex is inferred from the address format. */
    txHashRegex: v.optional(v.string()),
    /** Exchange tickers for the price feed; when absent, the built-in list by symbol is used. */
    priceTickers: v.optional(v.object({ coinbase: v.optional(v.string()), kraken: v.optional(v.string()), okx: v.optional(v.string()) })),
    /** Removed by an admin but kept because deals or the ledger refer to it. */
    archivedAt: v.optional(v.number()),
    sortOrder: v.number(),
    updatedAt: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_enabled", ["enabled", "sortOrder"]),

  prices: defineTable({
    coingeckoId: v.string(),
    usd: v.string(), // decimal string
    change24h: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_coingeckoId", ["coingeckoId"]),

  feeTiers: defineTable({
    fromUsdCents: v.number(),
    toUsdCents: v.optional(v.number()),
    pctBps: v.number(), // basis points: 325 = 3.25%
    minFeeUsdCents: v.number(),
    effectiveFrom: v.number(),
  }).index("by_effective", ["effectiveFrom"]),

  /** Admin settlement actions (replace approvalRequests + payouts; no chain integration). */
  settlements: defineTable({
    kind: v.union(
      v.literal("release"),
      v.literal("refund"),
      v.literal("split_release"),
      v.literal("split_refund"),
      v.literal("overpay_refund"),
      v.literal("swap_delivery"), // seller's swap coins → buyer
      v.literal("swap_return"), // seller's swap coins back to the seller
    ),
    txId: v.id("transactions"),
    assetKey: v.string(),
    amount: v.string(), // base units
    /** Legacy (before balances): the on-chain address it was sent to. */
    destination: v.optional(v.string()),
    /** Whose balance it credits (money model v3). */
    recipientId: v.optional(v.id("users")),
    destinationMemo: v.optional(v.string()),
    reason: v.string(),
    status: v.union(v.literal("pending"), v.literal("paid"), v.literal("cancelled")),
    createdBy: v.id("users"),
    paidBy: v.optional(v.id("users")),
    paidAt: v.optional(v.number()),
    txHash: v.optional(v.string()),
    networkFee: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_tx_kind", ["txId", "kind"])
    .index("by_txHash", ["txHash"]),

  /** Internal admin notes on a transaction (never shown to users). */
  txNotes: defineTable({
    txId: v.id("transactions"),
    authorId: v.id("users"),
    body: v.string(),
    at: v.number(),
  }).index("by_tx_at", ["txId", "at"]),

  /** Holdings ledger: insert-only record of crypto in/out of the company wallets per asset. */
  /** One row per user and asset: what they can withdraw now, and what's waiting on a withdrawal. */
  balances: defineTable({
    userId: v.id("users"),
    assetKey: v.string(),
    available: v.string(), // base units
    pending: v.string(), // base units, locked by requested withdrawals
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_asset", ["userId", "assetKey"]),

  /** Insert-only history of every balance change (the audit trail behind `balances`). */
  balanceEntries: defineTable({
    userId: v.id("users"),
    assetKey: v.string(),
    /** Signed change to `available`, base units. */
    amount: v.string(),
    kind: v.union(
      v.literal("deal_payout"),
      v.literal("deal_refund"),
      v.literal("overpay_refund"),
      v.literal("withdrawal_requested"),
      v.literal("withdrawal_cancelled"),
      v.literal("withdrawal_rejected"),
      v.literal("withdrawal_paid"),
      v.literal("withdrawal_adjusted"),
      v.literal("swap_received"),
      v.literal("swap_returned"),
      /** Manual change by an admin (adminUsers.adjustBalance); the reason is in `note` and the audit log. */
      v.literal("admin_credit"),
      v.literal("admin_debit"),
    ),
    /** Admin adjustments: the admin's reason. Internal, never shown to the user. */
    note: v.optional(v.string()),
    /** The admin who made a manual adjustment. */
    adminId: v.optional(v.id("users")),
    txId: v.optional(v.id("transactions")),
    settlementId: v.optional(v.id("settlements")),
    withdrawalId: v.optional(v.id("withdrawals")),
    at: v.number(),
  })
    .index("by_user_at", ["userId", "at"])
    .index("by_withdrawal", ["withdrawalId"]),

  withdrawals: defineTable({
    userId: v.id("users"),
    assetKey: v.string(),
    amount: v.string(), // base units taken from the balance
    walletId: v.id("payoutWallets"),
    destination: v.string(), // copied from the saved wallet when requested
    destinationMemo: v.optional(v.string()),
    status: v.union(v.literal("requested"), v.literal("paid"), v.literal("rejected"), v.literal("cancelled")),
    flags: v.array(v.string()),
    requestedAt: v.number(),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    txHash: v.optional(v.string()),
    /** Network fee the admin paid; the user receives amount − networkFee. */
    networkFee: v.optional(v.string()),
    rejectReason: v.optional(v.string()),
    /** What the user first asked for, when an admin changed the amount. */
    requestedAmount: v.optional(v.string()),
  })
    .index("by_user", ["userId", "requestedAt"])
    .index("by_status", ["status", "requestedAt"])
    .index("by_txHash", ["txHash"]),

  holdingsLedger: defineTable({
    assetKey: v.string(),
    direction: v.union(v.literal("in"), v.literal("out")),
    amount: v.string(),
    txId: v.optional(v.id("transactions")),
    refType: v.union(v.literal("payment"), v.literal("settlement"), v.literal("withdrawal"), v.literal("adjustment")),
    refId: v.optional(v.string()),
    note: v.optional(v.string()),
    at: v.number(),
  })
    .index("by_asset_at", ["assetKey", "at"])
    .index("by_tx", ["txId"])
    .index("by_refId", ["refId"]),

  riskEvents: defineTable({
    userId: v.optional(v.id("users")),
    txId: v.optional(v.id("transactions")),
    rule: v.string(),
    severity: v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
    details: v.optional(v.any()),
    resolved: v.boolean(),
    resolvedBy: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
    resolutionNote: v.optional(v.string()),
    at: v.number(),
  })
    .index("by_tx", ["txId"])
    .index("by_user", ["userId"])
    .index("by_resolved", ["resolved", "at"]),

  watchlist: defineTable({
    address: v.string(),
    note: v.string(),
    addedBy: v.id("users"),
    at: v.number(),
  }).index("by_address", ["address"]),

  // ───────────────────────── Platform ─────────────────────────
  settings: defineTable({
    key: v.string(),
    value: v.any(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  notifications: defineTable({
    userId: v.id("users"),
    type: v.string(),
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    txId: v.optional(v.id("transactions")),
    readAt: v.optional(v.number()),
    at: v.number(),
  })
    .index("by_user_at", ["userId", "at"])
    .index("by_user_read", ["userId", "readAt"]),

  contentItems: defineTable({
    kind: v.union(
      v.literal("faq"),
      v.literal("help_article"),
      v.literal("help_category"),
      v.literal("banner"),
      v.literal("usecase_faq"),
    ),
    slug: v.string(),
    title: v.string(),
    body: v.string(),
    seoTitle: v.optional(v.string()),
    seoDescription: v.optional(v.string()),
    category: v.optional(v.string()),
    status: v.union(v.literal("draft"), v.literal("published")),
    order: v.number(),
    helpfulYes: v.number(),
    helpfulNo: v.number(),
    updatedBy: v.optional(v.id("users")),
    publishedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_kind_slug", ["kind", "slug"])
    .index("by_kind_status", ["kind", "status", "order"])
    .searchIndex("search_body", { searchField: "body", filterFields: ["kind", "status"] })
    .searchIndex("search_title", { searchField: "title", filterFields: ["kind", "status"] }),

  supportTickets: defineTable({
    userId: v.optional(v.id("users")),
    name: v.optional(v.string()),
    email: v.string(),
    topic: v.string(),
    txRef: v.optional(v.string()),
    message: v.string(),
    status: v.union(v.literal("open"), v.literal("pending"), v.literal("closed")),
    assignedTo: v.optional(v.id("users")),
    replies: v.array(
      v.object({
        by: v.union(v.literal("user"), v.literal("admin")),
        authorId: v.optional(v.id("users")),
        body: v.string(),
        at: v.number(),
      }),
    ),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_user", ["userId"])
    .index("by_email", ["email"]),

  auditLog: defineTable({
    actorType,
    actorId: v.optional(v.id("users")),
    action: v.string(),
    entityType: v.string(),
    entityId: v.optional(v.string()),
    before: v.optional(v.any()),
    after: v.optional(v.any()),
    reason: v.optional(v.string()),
    ip: v.optional(v.string()),
    at: v.number(),
  })
    .index("by_entity", ["entityType", "entityId"])
    .index("by_actor_at", ["actorId", "at"])
    .index("by_at", ["at"]),
});
