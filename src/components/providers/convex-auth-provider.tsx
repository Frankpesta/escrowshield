"use client";

import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SessionKind } from "@/lib/auth/config";

const clients: Partial<Record<SessionKind, ConvexReactClient>> = {};
function getClient(kind: SessionKind) {
  return (clients[kind] ??= new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!));
}

type Cached = { jwt: string; expiresAt: number } | null;

async function requestToken(kind: SessionKind): Promise<Cached> {
  try {
    const res = await fetch(`/api/auth/token?kind=${kind}`, { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return null;
    const data = (await res.json()) as { jwt: string; expiresAt: number };
    return { jwt: data.jwt, expiresAt: data.expiresAt };
  } catch {
    return null;
  }
}

/**
 * Bridges the httpOnly session cookie to Convex: fetches a 5-minute JWT from
 * /api/auth/token and refreshes it before expiry (Convex calls fetchAccessToken).
 */
function useSessionAuth(kind: SessionKind) {
  const [state, setState] = useState<{ isLoading: boolean; isAuthenticated: boolean }>({
    isLoading: true,
    isAuthenticated: false,
  });
  const cache = useRef<Cached>(null);

  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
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

export function ConvexAuthProvider({ kind, children }: { kind: SessionKind; children: ReactNode }) {
  const client = getClient(kind);
  return (
    <ConvexProviderWithAuth client={client} useAuth={kind === "admin" ? useAdminAuth : useUserAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}

/** Public (unauthenticated) Convex access for marketing widgets. */
const publicClient = { current: null as ConvexReactClient | null };
export function getPublicConvexClient() {
  return (publicClient.current ??= new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!));
}
