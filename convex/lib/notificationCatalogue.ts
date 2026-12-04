/**
 * Notification catalogue (spec §11, revised for the v2 plan: no Telegram, no inspection,
 * plus KYC and manual payment confirmations).
 *
 * In-app notifications are always on. Email follows the user's preference for the group
 * a type belongs to, except security and money events, which can't be turned off.
 */

export type PrefGroup = {
  key: string;
  label: string;
  description: string;
  /** false = shown to the user as "always on". */
  canDisable: boolean;
  types: string[];
};

export const PREF_GROUPS: PrefGroup[] = [
  {
    key: "terms",
    label: "Offers and terms",
    description: "Counter-offers, accepted or declined terms, and when your counterparty joins.",
    canDisable: true,
    types: ["counter_offer", "terms_accepted", "terms_declined", "deal_joined"],
  },
  {
    key: "payment_reminders",
    label: "Payment reminders",
    description: "Reminders at 50% and 90% of the payment window.",
    canDisable: true,
    types: ["payment_reminder"],
  },
  {
    key: "delivery",
    label: "Delivery updates",
    description: "Delivery proof uploaded, delivery reminders and overdue deliveries.",
    canDisable: true,
    types: ["delivered", "delivery_reminder", "delivery_overdue"],
  },
  {
    key: "accepted",
    label: "Buyer accepted delivery",
    description: "When the buyer accepts and the deal moves to the release queue.",
    canDisable: true,
    types: ["delivery_accepted"],
  },
  {
    key: "ended",
    label: "Cancelled and expired deals",
    description: "Cancellation requests, cancellations and expiries.",
    canDisable: true,
    types: ["cancel_requested", "deal_cancelled", "deal_expired"],
  },
  {
    key: "chat",
    label: "Chat messages",
    description: "New messages from your counterparty, batched into one email every 10 minutes.",
    canDisable: true,
    types: ["chat"],
  },
  {
    key: "wallets",
    label: "Payout wallet changes",
    description: "When a payout wallet is added to or removed from your account.",
    canDisable: true,
    types: ["wallet_added", "wallet_removed"],
  },
  {
    key: "tier",
    label: "Account tier changes",
    description: "When your account tier or limits change.",
    canDisable: true,
    types: ["tier_changed"],
  },
  {
    key: "money",
    label: "Payments, balance and withdrawals",
    description: "Payment confirmations, underpayments, money added to your balance, and withdrawals.",
    canDisable: false,
    types: [
      "payment_submitted",
      "payment_confirmed",
      "payment_underpaid",
      "payment_not_found",
      "settlement_paid",
      "balance_credited",
      "withdrawal_requested",
      "withdrawal_paid",
      "withdrawal_rejected",
    ],
  },
  {
    key: "disputes",
    label: "Disputes and holds",
    description: "Disputes opened, evidence requests, decisions, holds and messages from our team.",
    canDisable: false,
    types: [
      "dispute_opened",
      "dispute_evidence",
      "dispute_info_requested",
      "dispute_overdue",
      "dispute_decided",
      "deal_on_hold",
      "deal_hold_released",
      "admin_message",
    ],
  },
  {
    key: "account",
    label: "Account and security",
    description: "Identity verification results, password and email changes, and sign-in alerts.",
    canDisable: false,
    types: ["kyc_approved", "kyc_rejected", "deal_invite", "support_reply", "account_status"],
  },
];

const BY_TYPE = new Map<string, PrefGroup>();
for (const g of PREF_GROUPS) for (const t of g.types) BY_TYPE.set(t, g);

export function groupForType(type: string): PrefGroup | undefined {
  return BY_TYPE.get(type);
}

export type Prefs = Record<string, { inApp: boolean; email: boolean }>;

/** Whether an email should go out for this type under the user's stored prefs. Unknown types default to on. */
export function emailAllowed(type: string, prefs: Prefs | undefined): boolean {
  const g = BY_TYPE.get(type);
  if (!g || !g.canDisable) return true;
  return prefs?.[g.key]?.email ?? true;
}

/** Chat emails wait this long so a burst of messages becomes one email. */
export const CHAT_EMAIL_DELAY_MS = 10 * 60 * 1000;
