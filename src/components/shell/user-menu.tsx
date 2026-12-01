"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Shield, User } from "lucide-react";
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

export function UserMenu({
  name,
  email,
  kind = "user",
}: {
  name: string;
  email?: string;
  kind?: "user" | "admin";
}) {
  const router = useRouter();
  async function signOut() {
    await postAuth(kind === "admin" ? "admin-logout" : "logout", {});
    router.replace(kind === "admin" ? "/admin/login" : "/login");
    router.refresh();
  }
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
