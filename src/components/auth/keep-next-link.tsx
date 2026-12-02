"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";
import { safeNext } from "@/lib/auth/client";

/** Link between auth pages that keeps a safe `?next=` (e.g. a deal invite) across them. */
export function KeepNextLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const next = useSearchParams().get("next");
  const target = next && safeNext(next, "") ? `${href}?next=${encodeURIComponent(next)}` : href;
  return <Link href={target} {...props} />;
}
