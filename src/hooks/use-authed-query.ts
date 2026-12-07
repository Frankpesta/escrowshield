"use client";

import { useConvexAuth, useQueries, type RequestForQueries } from "convex/react";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { getFunctionName } from "convex/server";
import { ConvexError, convexToJson, type Value } from "convex/values";
import { useEffect, useMemo } from "react";
import { useEndSession } from "@/components/providers/convex-auth-provider";

function isSessionEnded(e: unknown) {
  if (!(e instanceof ConvexError)) return false;
  const d = e.data as { code?: string } | string;
  return typeof d === "object" && d !== null && d.code === "UNAUTHENTICATED";
}

/**
 * useQuery that waits until the session JWT is ready, so dashboard pages can render
 * (and be prerendered/validated) before auth resolves. Returns undefined while loading.
 *
 * The JWT lives a few minutes, but the server re-checks the session on every query. If the
 * session ends meanwhile (signed out in another tab, "sign out everywhere", expiry), the query
 * fails with UNAUTHENTICATED: instead of crashing the page, the tab is marked signed out and
 * the layout sends the user to sign in. Every other error is thrown as useQuery would.
 */
export function useAuthedQuery<Q extends FunctionReference<"query">>(
  query: Q,
  args: FunctionArgs<Q> | "skip" = {} as FunctionArgs<Q>,
): FunctionReturnType<Q> | undefined {
  const { isAuthenticated } = useConvexAuth();
  const endSession = useEndSession();
  const active = isAuthenticated && args !== "skip";
  // Callers pass fresh args objects each render: key the subscription on their value.
  const argsKey = active ? JSON.stringify(convexToJson(args as Value)) : "";
  const name = getFunctionName(query);
  const request: RequestForQueries = useMemo(
    () => (active ? { q: { query, args: args as Record<string, Value> } } : ({} as RequestForQueries)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, argsKey, name],
  );
  const result = useQueries(request).q as FunctionReturnType<Q> | Error | undefined;
  const ended = isSessionEnded(result);

  useEffect(() => {
    if (ended) endSession();
  }, [ended, endSession]);

  if (ended) return undefined;
  if (result instanceof Error) throw result;
  return result;
}
