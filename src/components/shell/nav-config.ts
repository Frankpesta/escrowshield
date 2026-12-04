import {
  ArrowLeftRight,
  ArrowUpFromLine,
  BarChart3,
  Banknote,
  BadgeCheck,
  Bell,
  Coins,
  FileText,
  Gauge,
  HelpCircle,
  LayoutDashboard,
  Landmark,
  LifeBuoy,
  ListChecks,
  Percent,
  Scale,
  ScrollText,
  Settings,
  ShieldAlert,
  Users,
  UserCog,
  Wallet,
  Receipt,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; badgeKey?: string };

/** User dashboard sidebar (§5, revised). */
export const APP_NAV: NavItem[] = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/transactions", label: "Transactions", icon: ArrowLeftRight, badgeKey: "needsAction" },
  { href: "/app/balance", label: "Balance", icon: Landmark },
  { href: "/app/wallets", label: "Payout wallets", icon: Wallet },
  { href: "/app/disputes", label: "Disputes", icon: Scale },
  { href: "/app/notifications", label: "Notifications", icon: Bell, badgeKey: "unread" },
  { href: "/app/settings", label: "Settings", icon: Settings },
  { href: "/app/help", label: "Help", icon: HelpCircle },
];

/** Admin console modules (§6, revised for manual confirmations + KYC). */
export const ADMIN_NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Operations",
    items: [
      { href: "/admin", label: "Overview", icon: Gauge },
      { href: "/admin/payments", label: "Payment confirmations", icon: Receipt, badgeKey: "payments" },
      { href: "/admin/queue", label: "Release & refunds", icon: ListChecks, badgeKey: "queue" },
      { href: "/admin/withdrawals", label: "Withdrawals", icon: ArrowUpFromLine, badgeKey: "withdrawals" },
      { href: "/admin/kyc", label: "KYC reviews", icon: BadgeCheck, badgeKey: "kyc" },
      { href: "/admin/disputes", label: "Disputes", icon: Scale, badgeKey: "disputes" },
      { href: "/admin/transactions", label: "Transactions", icon: ArrowLeftRight },
      { href: "/admin/settlements", label: "Settlements", icon: Banknote },
      { href: "/admin/holdings", label: "Holdings", icon: Wallet },
      { href: "/admin/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    group: "People & risk",
    items: [
      { href: "/admin/users", label: "Users", icon: Users },
      { href: "/admin/risk", label: "Risk & watchlist", icon: ShieldAlert },
      { href: "/admin/support", label: "Support tickets", icon: LifeBuoy, badgeKey: "support" },
    ],
  },
  {
    group: "Platform",
    items: [
      { href: "/admin/assets", label: "Crypto assets", icon: Coins },
      { href: "/admin/fees", label: "Fees", icon: Percent },
      { href: "/admin/settings", label: "Platform settings", icon: Settings },
      { href: "/admin/content", label: "Content", icon: FileText },
      { href: "/admin/team", label: "Admin team", icon: UserCog },
      { href: "/admin/audit", label: "Audit log", icon: ScrollText },
    ],
  },
];

