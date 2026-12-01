# EscrowShield — 16. Authentication (custom)

> Part of the EscrowShield product & build documentation (Dec 2026). The four canvas designs (landing, user dashboard, transaction detail, admin dashboard) are a visual guide only — every page and screen specified in these documents is to be built in full, following the same design language.

EscrowShield uses its own authentication system: email + password, email verification and server-side sessions, with no hosted auth provider and no 2FA. All credentials and sessions live in Convex. Next.js route handlers handle the browser side: cookies, redirects and bot checks. The cryptography uses small, well-reviewed libraries rather than code written from scratch.

## Design principles

- **Sessions are opaque and stored server-side.** A random token sits in an httpOnly cookie, and only its SHA-256 hash is stored, so sessions can be revoked instantly.
- **The Convex client gets short-lived JWTs.** These are minted from a valid session, last 5 minutes, and are checked by Convex as a custom JWT provider.
- **No 2FA and no extra confirmation steps.** Once signed in, users and admins act without re-entering their password. Payout wallets are usable as soon as they are saved.
- **No user enumeration.** Sign-up, login and password reset give the same response whether or not the account exists.
- **One central auth module**, so every rule lives in one place and is covered by tests.

## Libraries

| Need | Library |
| --- | --- |
| Password hashing | `@node-rs/argon2` (Argon2id), run in a Convex Node action (`"use node"`) |
| Random tokens, SHA-256, encodings | `@oslojs/crypto`, `@oslojs/encoding` |
| JWT signing and JWKS | `jose` (ES256) |
| Bot protection | Cloudflare Turnstile (sign-up, password reset, and login after 2 failures) |
| Breached-password check | Have I Been Pwned range API (k-anonymity; only the first 5 hash characters leave the server) |

## Architecture

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js /api/auth/*
    participant C as Convex HTTP actions /auth/*
    participant DB as Convex DB
    B->>N: POST /api/auth/login (email, password, turnstile)
    N->>C: forward + X-Internal-Auth secret, IP, user agent
    C->>DB: rate-limit check, load credentials
    C->>C: Argon2id verify (Node action)
    C->>DB: create session
    C-->>N: session token (raw, once)
    N-->>B: Set-Cookie __Host-es_session (httpOnly, Secure, SameSite=Lax)
    B->>N: GET /api/auth/token
    N->>C: validate session hash
    C-->>N: user id, role
    N-->>B: 5-min ES256 JWT
    B->>DB: Convex queries/mutations with Bearer JWT (customJwt provider, JWKS at /.well-known/jwks.json)
```

- **Next.js route handlers** (`/api/auth/*`, server-only):
  - set and clear cookies;
  - verify Turnstile;
  - check the `Origin` header on every POST (CSRF);
  - forward requests to Convex HTTP actions with a shared secret header (`AUTH_INTERNAL_SECRET`), passing the client IP and user agent.
- **Convex HTTP actions** (`/auth/*`) own all logic and data: they reject any call without the shared secret.
- **Convex client identity:**
  - `auth.config.ts` declares a `customJwt` provider with issuer `https://escrowshield.<tld>`, the app's JWKS URL and algorithm ES256;
  - the client uses `ConvexProviderWithAuth` with a `useAuth` hook that fetches `/api/auth/token` and refreshes before expiry;
  - server components call `fetchQuery` with a token minted on the server.
- **JWT claims:** `sub` (user ID), `sid` (session ID), `role` (`user` or `admin`), `exp` (5 min).
  - Every Convex function resolves the user from `ctx.auth.getUserIdentity()`, then re-checks that the session behind `sid` is still active, so a revoked session stops working at once and not only when the JWT expires.
- **Signing keys:** an ES256 key pair stored in environment variables. Rotate every 90 days, keeping both keys in the JWKS during the overlap.
- **Middleware:** protects `/app/*` and `/admin/*` by checking that the session cookie exists. Real validation happens on the token call.

## Session rules

| | Users | Admins |
| --- | --- | --- |
| Cookie | `__Host-es_session` | `__Host-es_admin` (separate session, separate login at `/admin/login`) |
| Idle timeout | 7 days | 30 minutes |
| Absolute lifetime | 30 days | 8 hours |
| IP allowlist | — | Optional, per admin |

- **Token rotation:** session tokens rotate on login and on password change. `lastSeenAt` updates at most once every 5 minutes to limit writes.
- **Revocation:** sessions are revoked on logout and password change. Admins can force-sign-out any user from the admin console.

## Flows

1. **Sign up:**
   - The user enters email, username, password and accepts the terms; Turnstile runs.
   - Password rules: 10–128 characters, not in the HIBP breached list, not containing the email or username.
   - The account is created as `unverified`, and a 6-digit email code (15 min, 5 attempts) is sent. The response is the same whether or not the email is already registered; an existing owner gets a "someone tried to sign up with your email" message instead.
2. **Verify email:** a correct code marks the email verified and starts a session. A verified email is required before creating or accepting a transaction.
3. **Log in:**
   - The user enters email and password.
   - Wrong credentials give one generic error.
4. **Log out:** the session is revoked server-side and the cookie cleared.
5. **Forgot password:**
   - The response is always "if an account exists, we've emailed a link".
   - The link token is 32 random bytes, stored hashed, valid for 30 minutes and single use.
   - On reset, every session is revoked and a notification email goes out.
6. **Change password:** needs the current password; all other sessions are revoked.
7. **Change email:**
   - A code is sent to the new address and an alert to the old one.
   - The change applies once the new address is verified.
8. **Admin-forced password reset:** an admin can force a reset (written reason, audited). All sessions are revoked and the user must reset by email.
9. **Admin invite:**
   - An existing admin invites by email; the link is valid for 48 h.
   - The invitee sets a password, which unlocks the admin login.

## Brute-force and abuse protection

| Control | Limit |
| --- | --- |
| Failed logins per account | 5 in 15 min, then a 15 min lock; the lock doubles each time (max 24 h); the owner is emailed on lock |
| Failed logins per IP | 20 in 15 min, then Turnstile required; 100 per hour, then a block for 1 h |
| Email codes | 5 attempts per code; 3 sends per 15 min per email |
| Password reset requests | 3 per hour per email, 10 per hour per IP |
| Sign-ups | 5 per hour per IP |

Password and token comparisons use constant-time functions.

## Data model additions (Convex)

| Table | Key fields | Indexes |
| --- | --- | --- |
| `credentials` | userId, passwordHash (Argon2id string, params embedded), passwordUpdatedAt | by_user |
| `authSessions` | userId, tokenHash, kind (user, admin), state (active, revoked), createdAt, lastSeenAt, idleExpiresAt, absoluteExpiresAt, ip, userAgent, revokedAt?, revokedReason? | by_tokenHash, by_user_state |
| `authTokens` | purpose (verify_email, reset_password, change_email, admin_invite), userId?, email, tokenHash, attempts, expiresAt, usedAt? | by_tokenHash, by_email_purpose |
| `authThrottle` | key (email:x, ip:y), failures, windowStart, lockedUntil?, lockCount | by_key |

`users` gains `emailVerifiedAt`.

## Pages

`/signup`, `/verify-email`, `/login`, `/forgot-password`, `/reset-password/[token]`, `/admin/login`, `/admin/invite/[token]`. Settings › Security covers: change password, login history, anti-phishing code.

All auth pages use the split auth layout from §4: form on the left, navy brand panel on the right.

## Emails added to §11

1. Verification code.
2. Password reset link.
3. Password changed.
4. Email change code and old-address alert.
5. Account locked after failed attempts.
6. Admin invite.

## Tests

The following are added to §14 (convex-test plus Playwright):

- **Session lifecycle:** create, idle expiry, absolute expiry, rotation, revocation stopping a still-valid JWT on the next call.
- **Account protection:**
  - no user enumeration on sign-up, login and reset (same response body and comparable timing);
  - login lockout timing;
  - reset revokes all sessions.
- **Request security:**
  - Origin/CSRF rejection;
  - Convex HTTP actions refusing calls without the internal secret;
  - admin cookie not accepted on user routes and the reverse.

The penetration test (Milestone 8) must cover authentication explicitly.
