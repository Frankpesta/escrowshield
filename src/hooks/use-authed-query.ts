"use client";

import { useConvexAuth, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";

/**
 * useQuery that waits until the session JWT is ready, so dashboard pages can render
 * (and be prerendered/validated) before auth resolves. Returns undefined while loading.
 */
export function useAuthedQuery<Q extends FunctionReference<"query">>(
  query: Q,
  args: FunctionArgs<Q> | "skip" = {} as FunctionArgs<Q>,
): FunctionReturnType<Q> | undefined {
  const { isAuthenticated } = useConvexAuth();
  return useQuery(query, ...([isAuthenticated && args !== "skip" ? args : "skip"] as [FunctionArgs<Q> | "skip"]));
}
