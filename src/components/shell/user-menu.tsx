"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, LogOut, Shield, User } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { postAuth } from "@/lib/auth/client";
import { beginSignOut } from "@/components/providers/convex-auth-provider";
import { cn } from "@/lib/utils";

/**
 * Ends the session and returns to the right login page. The tab is marked signed out first, so
 * live queries stop before the server revokes the session (otherwise they error on the way out).
 */
function useSignOut(kind: "user" | "admin") {
  const router = useRouter();
  return async function signOut() {
    beginSignOut(kind);
    await postAuth(kind === "admin" ? "admin-logout" : "logout", {});
    router.replace(kind === "admin" ? "/admin/login" : "/login");
    router.refresh();
  };
}

/** Red sign-out button for the bottom of the sidebars. */
export function SignOutButton({ kind = "user", className }: { kind?: "user" | "admin"; className?: string }) {
  const signOut = useSignOut(kind);
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await signOut();
        } finally {
          setPending(false);
        }
      }}
      className={cn(
        "flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-red-600 text-sm font-semibold text-white transition-colors outline-none hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar disabled:opacity-70",
        className,
      )}
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
      Sign out
    </button>
  );
}

export function UserMenu({
  name,
  email,
  kind = "user",
}: {
  name: string;
  email?: string;
  kind?: "user" | "admin";
}) {
  const signOut = useSignOut(kind);
  const base = kind === "admin" ? "/admin/account" : "/app/settings";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account menu">
        <Avatar className="size-9">
          <AvatarFallback className="bg-navy-800 font-heading text-sm font-semibold text-white">
            {name.slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>
          <div className="truncate font-medium">{name}</div>
          {email && <div className="truncate text-xs font-normal text-muted-foreground">{email}</div>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={kind === "admin" ? base : `${base}?tab=profile`}>
            <User /> Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={kind === "admin" ? base : `${base}?tab=security`}>
            <Shield /> Security
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
