import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/** The Convex deployment the browser talks to (queries over WebSocket, file URLs, KYC files over HTTP actions). */
function convexOrigins() {
  const cloud = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  const site = process.env.NEXT_PUBLIC_CONVEX_SITE_URL ?? cloud.replace(/\.convex\.cloud$/, ".convex.site");
  const origin = (u: string) => {
    try {
      return new URL(u).origin;
    } catch {
      return null;
    }
  };
  const http = [origin(cloud), origin(site)].filter((x): x is string => !!x);
  const ws = http.filter((o) => o.startsWith("https://")).map((o) => o.replace(/^https:/, "wss:"));
  return { http, ws };
}

/**
 * Content Security Policy without nonces (see the Next.js CSP guide): nonces would force every
 * page to render dynamically and drop the static shells. Inline scripts stay allowed, so XSS
 * defence rests on React escaping and on never rendering raw HTML (chat is text, CMS Markdown
 * never emits HTML). This policy still blocks third-party scripts, framing, plugins, <base>
 * hijacking and connections to anything but this site, Convex, Turnstile and the Smartsupp
 * live-chat widget.
 */
function csp() {
  const convex = convexOrigins();
  const turnstile = "https://challenges.cloudflare.com";
  // Smartsupp live chat: loader, widget bundle, API/websocket, uploaded files and avatars.
  const chat = ["https://*.smartsupp.com", "https://*.smartsuppchat.com", "https://*.smartsuppcdn.com"];
  const chatWs = ["wss://*.smartsupp.com", "wss://*.smartsuppchat.com"];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", turnstile, ...chat, ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'", ...chat],
    "img-src": ["'self'", "data:", "blob:", ...convex.http, ...chat],
    "font-src": ["'self'", "data:", ...chat],
    "media-src": ["'self'", ...chat],
    "connect-src": ["'self'", ...convex.http, ...convex.ws, ...chat, ...chatWs, ...(isDev ? ["ws://localhost:*", "ws://127.0.0.1:*"] : [])],
    "frame-src": ["'self'", "blob:", turnstile, ...chat],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const policy = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (!isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp() },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
