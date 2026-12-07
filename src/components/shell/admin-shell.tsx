"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useConvexAuth } from "convex/react";
import { Menu } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Logo } from "@/components/brand/logo";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ADMIN_NAV } from "./nav-config";
import { SidebarNav } from "./sidebar-nav";
import { SignOutButton, UserMenu } from "./user-menu";
import { AlertsBell } from "@/components/admin/alerts-bell";

function AdminSidebar() {
  const o = useAuthedQuery(api.adminReports.overview);
  const badges = o?.badges ?? {};
  return (
    <div className="scrollbar-none flex h-full flex-col gap-6 overflow-y-auto overscroll-contain p-4">
      <div className="px-2 pt-1">
        <Logo href="/admin" />
        <p className="mt-2 text-[11px] font-semibold tracking-[0.14em] text-emerald-400/90 uppercase">Admin console</p>
      </div>
      <nav aria-label="Admin" className="flex-1 space-y-6">
        {ADMIN_NAV.map((g) => (
          <div key={g.group}>
            <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-sidebar-foreground/50 uppercase">{g.group}</p>
            <SidebarNav items={g.items} root="/admin" badges={badges} />
          </div>
        ))}
      </nav>
      <SignOutButton kind="admin" className="py-2" />
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useAuthedQuery(api.users.me);
  // Keyed by pathname: navigating anywhere closes the mobile sheet.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (v: boolean) => setOpenOn(v ? pathname : null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace("/admin/login");
  }, [isLoading, isAuthenticated, router]);

  return (
    <div className="admin-theme min-h-dvh bg-surface lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh bg-sidebar text-sidebar-foreground lg:block">
        <AdminSidebar />
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-white/90 px-4 backdrop-blur lg:px-8">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger className="rounded-md p-2 lg:hidden" aria-label="Open menu">
              <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent side="left" className="admin-theme w-72 border-0 bg-sidebar p-0 text-sidebar-foreground">
              <SheetTitle className="sr-only">Admin menu</SheetTitle>
              <AdminSidebar />
            </SheetContent>
          </Sheet>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-navy-900">{me ? (me.displayName ?? me.username) : " "}</p>
            <p className="text-xs text-muted-foreground">Super admin</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <AlertsBell />
            {me ? (
              <UserMenu name={me.displayName ?? me.username} email={me.email} kind="admin" />
            ) : (
              <div className="size-9 animate-pulse rounded-full bg-muted" />
            )}
          </div>
        </header>
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
