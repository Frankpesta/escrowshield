"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav-config";

export function isActive(pathname: string, href: string, root: string) {
  return href === root ? pathname === root : pathname === href || pathname.startsWith(`${href}/`);
}

type NavProps = { items: NavItem[]; root: string; badges?: Record<string, number | undefined> };

/**
 * The pathname is read in a Suspense-wrapped leaf so the shell stays in the static
 * shell even on routes with dynamic params (Cache Components).
 */
export function SidebarNav(props: NavProps) {
  return (
    <Suspense fallback={<NavList {...props} pathname="" />}>
      <NavWithPath {...props} />
    </Suspense>
  );
}

function NavWithPath(props: NavProps) {
  return <NavList {...props} pathname={usePathname()} />;
}

function NavList({ items, root, badges = {}, pathname }: NavProps & { pathname: string }) {
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const active = isActive(pathname, item.href, root);
        const badge = item.badgeKey ? badges[item.badgeKey] : undefined;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
              )}
            >
              <item.icon className={cn("size-4.5 shrink-0", active ? "text-emerald-400" : "opacity-80")} />
              <span className="flex-1 truncate">{item.label}</span>
              {!!badge && (
                <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-semibold text-navy-950">
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
