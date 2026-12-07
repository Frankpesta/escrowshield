"use client";

import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SessionKind } from "@/lib/auth/config";

const clients: Partial<Record<SessionKind, ConvexReactClient>> = {};
function getClient(kind: SessionKind) {
  return (clients[kind] ??= new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!));
}

type Cached = { jwt: string; expiresAt: number } | null;

/**
 * Fetches a short-lived Convex JWT for the session cookie. Only a 401/403 means "signed out";
 * network errors and 5xx (e.g. the server restarting or a route still compiling in dev) are
 * retried with backoff, so a brief blip right after sign-in doesn't bounce the user to login.
 */
async function requestToken(kind: SessionKind): Promise<Cached> {
  const delays = [0, 400, 1200, 3000];
  for (const delay of delays) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    try {
      const res = await fetch(`/api/auth/token?kind=${kind}`, { cache: "no-store", credentials: "same-origin" });
      if (res.status === 401 || res.status === 403) return null;
      if (!res.ok) continue;
      const data = (await res.json()) as { jwt?: string; expiresAt?: number };
      if (!data.jwt || !data.expiresAt) continue;
      return { jwt: data.jwt, expiresAt: data.expiresAt };
    } catch {
      // Network error: try again.
    }
  }
  return null;
}

/**
 * Bridges the httpOnly session cookie to Convex: fetches a 5-minute JWT from
 * /api/auth/token and refreshes it before expiry (Convex calls fetchAccessToken).
 */
/** Listeners per session kind, so sign-out can drop auth before the server revokes the session. */
const signOutListeners: Record<SessionKind, Set<() => void>> = { user: new Set(), admin: new Set() };

/**
 * Marks this tab signed out *before* the logout request. Every authenticated query unsubscribes
 * first (useAuthedQuery skips when signed out), so none re-runs against the revoked session and
 * throws "sign-in required" on the way out.
 */
export function beginSignOut(kind: SessionKind) {
  for (const fn of signOutListeners[kind]) fn();
}

function useSessionAuth(kind: SessionKind) {
  const [state, setState] = useState<{ isLoading: boolean; isAuthenticated: boolean }>({
    isLoading: true,
    isAuthenticated: false,
  });
  const cache = useRef<Cached>(null);
  const signedOut = useRef(false);

  /*
   * Next 16 (cacheComponents) keeps a route mounted but hidden (React <Activity>) when you
   * navigate away, and restores its state when you come back. Without this, a console left in
   * the "signed out" state would bounce you to the login page right after a successful login.
   * So: whenever this tree is hidden, forget the session and go back to "checking"; when it is
   * shown again, the effect below fetches a fresh token before anything decides to redirect.
   */
  useLayoutEffect(() => {
    signedOut.current = false;
    return () => {
      cache.current = null;
      setState({ isLoading: true, isAuthenticated: false });
    };
  }, []);

  useEffect(() => {
    const onSignOut = () => {
      signedOut.current = true;
      cache.current = null;
      setState({ isLoading: false, isAuthenticated: false });
    };
    signOutListeners[kind].add(onSignOut);
    return () => {
      signOutListeners[kind].delete(onSignOut);
    };
  }, [kind]);

  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      if (signedOut.current) return null;
      const c = cache.current;
      if (!forceRefreshToken && c && c.expiresAt - Date.now() > 30_000) return c.jwt;
      const fresh = await requestToken(kind);
      cache.current = fresh;
      setState({ isLoading: false, isAuthenticated: !!fresh });
      return fresh?.jwt ?? null;
    },
    [kind],
  );

  useEffect(() => {
    let cancelled = false;
    requestToken(kind).then((fresh) => {
      if (cancelled) return;
      cache.current = fresh;
      setState({ isLoading: false, isAuthenticated: !!fresh });
    });
    return () => {
      cancelled = true;
    };
  }, [kind]);

  return useMemo(() => ({ ...state, fetchAccessToken }), [state, fetchAccessToken]);
}

const useUserAuth = () => useSessionAuth("user");
const useAdminAuth = () => useSessionAuth("admin");

const noop = () => {};
const EndSessionContext = createContext<() => void>(noop);

/**
 * Called when the server reports the session is gone (UNAUTHENTICATED) while this tab still
 * holds a valid JWT: marks the tab signed out, so the layout redirects to sign-in.
 */
export const useEndSession = () => useContext(EndSessionContext);

export function ConvexAuthProvider({ kind, children }: { kind: SessionKind; children: ReactNode }) {
  const client = getClient(kind);
  const endSession = useCallback(() => beginSignOut(kind), [kind]);
  return (
    <EndSessionContext.Provider value={endSession}>
      <ConvexProviderWithAuth client={client} useAuth={kind === "admin" ? useAdminAuth : useUserAuth}>
        {children}
      </ConvexProviderWithAuth>
    </EndSessionContext.Provider>
  );
}

/** Public (unauthenticated) Convex access for marketing widgets. */
const publicClient = { current: null as ConvexReactClient | null };
export function getPublicConvexClient() {
  return (publicClient.current ??= new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!));
}
