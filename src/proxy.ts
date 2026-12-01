import { NextResponse, type NextRequest } from "next/server";
import { COOKIES } from "@/lib/auth/config";

/**
 * Optimistic route protection (§16): only checks that the session cookie exists.
 * Real validation happens when the page fetches its Convex token.
 */
const ADMIN_PUBLIC = ["/admin/login", "/admin/invite/", "/admin/reset-password/"];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (pathname.startsWith("/admin")) {
    if (ADMIN_PUBLIC.some((p) => pathname === p || pathname.startsWith(p))) return NextResponse.next();
    if (!req.cookies.has(COOKIES.admin)) {
      const url = new URL("/admin/login", req.url);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (pathname === "/app" || pathname.startsWith("/app/")) {
    if (!req.cookies.has(COOKIES.user)) {
      const url = new URL("/login", req.url);
      url.searchParams.set("next", pathname + search);
      return NextResponse.redirect(url);
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/app", "/app/:path*", "/admin", "/admin/:path*"],
};
