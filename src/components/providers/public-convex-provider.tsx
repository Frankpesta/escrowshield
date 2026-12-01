"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";

let client: ConvexReactClient | null = null;
const getClient = () => (client ??= new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!));

/** Unauthenticated Convex access for live widgets on the public site (calculator, help search). */
export function PublicConvexProvider({ children }: { children: ReactNode }) {
  return <ConvexProvider client={getClient()}>{children}</ConvexProvider>;
}
