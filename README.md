# Es-crow

Custodial crypto escrow for digital deals. Next.js 16 (App Router) + Convex.

- **Spec:** `docs/` (01–16) — **`docs/IMPLEMENTATION-PLAN.md` overrides the spec where they differ.**
- **Stack:** Next.js, TypeScript, Tailwind v4, shadcn/ui, Motion · Convex (DB, functions, auth state, files, crons).

## Getting started

```bash
pnpm install
cp .env.example .env.local        # then fill AUTH_INTERNAL_SECRET
pnpm dev:convex                    # terminal 1: Convex dev deployment (writes NEXT_PUBLIC_CONVEX_*)
npx convex env set AUTH_INTERNAL_SECRET <same value>
npx convex env set APP_URL http://localhost:3000
pnpm seed                          # assets, fee tiers, FAQ
pnpm dev                           # terminal 2: http://localhost:3000
```

First admin: `npx convex run seed:inviteAdmin '{"email":"you@example.com"}'` prints an invite URL
and emails it. Email needs `RESEND_API_KEY` and `EMAIL_FROM` set on the Convex deployment
(`npx convex env set ...`), with the sender's domain verified in Resend; email content is never
stored or logged.

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm test
```

## Layout

```
convex/            backend: schema, auth (authCore, authNode, http), email, seed, lib/
src/app/(marketing) public site      src/app/(auth)  login, signup, verify, reset
src/app/app        user dashboard     src/app/admin   admin console (+ admin auth pages)
src/app/api/auth   cookie/CSRF/Turnstile bridge to Convex /auth/*
src/proxy.ts       optimistic route protection for /app and /admin
tests/             unit (Vitest) and convex (convex-test)
```
