"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { ArrowLeftRight, Bell, Info, LayoutDashboard, Menu, OctagonPause, Plus, Search, ShieldCheck, Wrench } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { APP_NAV } from "./nav-config";
import { SidebarNav, isActive } from "./sidebar-nav";
import { SignOutButton, UserMenu } from "./user-menu";
import { KycGate } from "@/components/app/kyc/kyc-gate";

type Me = NonNullable<ReturnType<typeof useAuthedQuery<typeof api.users.me>>>;

function TierCard({ me }: { me: Me }) {
  const verified = me.kycStatus === "approved";
  return (
    <Link
      href={verified ? "/app/limits" : "/app/verification"}
      className="block rounded-xl border border-sidebar-border bg-navy-950/40 p-3 text-xs text-sidebar-foreground hover:bg-sidebar-accent/50"
    >
      <div className="flex items-center gap-2 font-medium text-white">
        <ShieldCheck className={cn("size-4", verified ? "text-emerald-400" : "text-amber-400")} />
        {verified ? `Tier ${me.tier} account` : "Identity not verified"}
      </div>
      <p className="mt-1 text-sidebar-foreground/70">
        {verified
          ? "See your limits and how to raise them."
          : me.kycStatus === "pending"
            ? "Your documents are being reviewed."
            : "Verify your identity to start trading."}
      </p>
    </Link>
  );
}

function SidebarContents({ me, badge, unread }: { me: Me | null | undefined; badge?: number; unread?: number }) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <Logo href="/app" className="px-2 pt-1" />
      <Button asChild className="h-10 w-full bg-emerald-500 font-semibold text-navy-950 hover:bg-emerald-400">
        <Link href="/app/transactions/new">
          <Plus className="size-4" /> New transaction
        </Link>
      </Button>
      <nav aria-label="Dashboard" className="flex-1">
        <SidebarNav items={APP_NAV} root="/app" badges={{ needsAction: badge, unread }} />
      </nav>
      {me && <TierCard me={me} />}
      <SignOutButton />
    </div>
  );
}

function KycBanner({ me }: { me: Me }) {
  if (me.kycStatus === "approved") return null;
  const pending = me.kycStatus === "pending";
  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-b px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between lg:px-8",
        pending ? "border-navy-100 bg-navy-50 text-navy-800" : "border-amber-200 bg-amber-50 text-amber-900",
      )}
    >
      <p>
        {!me.emailVerified
          ? "Verify your email address to continue."
          : pending
            ? "Thanks — our team is reviewing your identity documents. You'll get an email when it's done."
            : me.kycStatus === "rejected"
              ? "Your identity verification needs another look. Please resubmit your documents."
              : "Verify your identity to create, accept, pay for or get paid for transactions."}
      </p>
      {!pending && (
        <Button asChild size="sm" variant="outline" className="shrink-0 bg-white">
          <Link href={me.emailVerified ? "/app/verification" : `/verify-email?email=${encodeURIComponent(me.email)}`}>
            {me.emailVerified ? "Verify identity" : "Verify email"}
          </Link>
        </Button>
      )}
    </div>
  );
}

/** Kill switch banner (admin settings). Public query, so it shows before sign-in resolves. */
function PlatformBanner() {
  const p = useQuery(api.platform.status);
  if (!p) return null;
  if (!p.maintenance && !p.pauseNewDeals) {
    if (!p.banner) return null;
    const warn = p.banner.tone === "warning";
    return (
      <div
        role="status"
        className={cn(
          "flex items-center gap-3 border-b px-4 py-3 text-sm lg:px-8",
          warn ? "border-amber-200 bg-amber-50 text-amber-900" : "border-sky-200 bg-sky-50 text-sky-900",
        )}
      >
        <Info className="size-4 shrink-0" />
        <p>{p.banner.text}</p>
      </div>
    );
  }
  const Icon = p.maintenance ? Wrench : OctagonPause;
  return (
    <div role="status" className="flex items-center gap-3 border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 lg:px-8">
      <Icon className="size-4 shrink-0" />
      <p>
        {p.maintenance
          ? "EscrowShield is under short maintenance. Deal actions are paused; your funds stay safe in escrow."
          : "New deals are paused for a short while. Deals already in progress continue as normal."}
      </p>
    </div>
  );
}

const MOBILE_TABS = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/app/transactions/new", label: "New", icon: Plus },
  { href: "/app/notifications", label: "Alerts", icon: Bell },
];

/** Reads the pathname in a Suspense leaf so the shell stays static on dynamic routes. */
function GatedContent({ me, children }: { me: Me | null | undefined; children: ReactNode }) {
  return (
    <KycGate me={me} pathname={usePathname()}>
      {children}
    </KycGate>
  );
}

function MobileTabsWithPath({ unread }: { unread?: number }) {
  return <MobileTabs pathname={usePathname()} unread={unread} />;
}

/** Small count bubble on icons; hidden at zero. */
function CountDot({ n, className }: { n?: number; className?: string }) {
  if (!n) return null;
  return (
    <span className={cn("absolute -top-1 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-semibold text-white", className)}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

function MobileTabs({ pathname, unread }: { pathname: string; unread?: number }) {
  return (
    <>
      {MOBILE_TABS.map((t) => {
        const active = t.href === "/app/transactions/new" ? pathname === t.href : isActive(pathname, t.href, "/app") && pathname !== "/app/transactions/new";
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn("flex flex-col items-center gap-1 py-2 text-[11px] font-medium", active ? "text-emerald-700" : "text-muted-foreground")}
          >
            {t.label === "New" ? (
              <span className="-mt-5 flex size-11 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg">
                <t.icon className="size-5" />
              </span>
            ) : (
              <span className="relative">
                <t.icon className="size-5" />
                {t.href === "/app/notifications" && <CountDot n={unread} />}
              </span>
            )}
            {t.label}
          </Link>
        );
      })}
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useAuthedQuery(api.users.me);
  const badge = useAuthedQuery(api.transactions.needsActionCount);
  const unread = useAuthedQuery(api.notifications.unreadCount);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    // window.location (not usePathname) keeps the shell prerenderable on dynamic routes.
    if (!isLoading && !isAuthenticated) router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [isLoading, isAuthenticated, router]);


  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[260px_minmax(0,1fr)] print:block print:bg-white">
      <aside className="sticky top-0 hidden h-dvh bg-sidebar lg:block print:hidden">
        <SidebarContents me={me} badge={badge} unread={unread} />
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-col pb-20 lg:pb-0 print:pb-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-white/90 px-4 backdrop-blur lg:px-8 print:hidden">
          <div className="lg:hidden">
            <Logo href="/app" tone="dark" className="[&>span]:hidden sm:[&>span]:inline" />
          </div>
          <div className="relative hidden max-w-md flex-1 md:block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              placeholder="Search transactions by ID, title or counterparty"
              className="h-10 w-full rounded-lg border bg-surface pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const q = (e.target as HTMLInputElement).value.trim();
                  if (q) router.push(`/app/transactions?q=${encodeURIComponent(q)}`);
                }
              }}
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button asChild variant="ghost" size="icon" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
              <Link href="/app/notifications" className="relative">
                <Bell className="size-5" />
                <CountDot n={unread} className="top-0.5 right-0.5" />
              </Link>
            </Button>
            {me ? (
              <UserMenu name={me.displayName ?? me.username} email={me.email} />
            ) : (
              <div className="size-9 animate-pulse rounded-full bg-muted" />
            )}
          </div>
        </header>
        <div className="print:hidden">
          <PlatformBanner />
          {me && <KycBanner me={me} />}
        </div>
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 print:p-0">
          <Suspense fallback={null}>
            <GatedContent me={me}>{children}</GatedContent>
          </Suspense>
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Dashboard"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
      >
        <Suspense fallback={<MobileTabs pathname="" unread={unread} />}>
          <MobileTabsWithPath unread={unread} />
        </Suspense>
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger className="flex flex-col items-center gap-1 py-2 text-[11px] font-medium text-muted-foreground">
            <Menu className="size-5" />
            More
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-72 border-0 bg-sidebar p-0 text-sidebar-foreground"
            onClickCapture={(e) => {
              if ((e.target as HTMLElement).closest("a")) setMoreOpen(false);
            }}
          >
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <SidebarContents me={me} badge={badge} unread={unread} />
          </SheetContent>
        </Sheet>
      </nav>
    </div>
  );
}
