"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ConvexError } from "convex/values";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/convex-error";

function codeOf(e: unknown): string | null {
  if (e instanceof ConvexError) {
    const d = e.data as { code?: string } | string;
    return typeof d === "object" && d ? (d.code ?? null) : null;
  }
  // A malformed ID in the URL fails argument validation: to the user, that's a broken link.
  if (e instanceof Error && /ArgumentValidationError/.test(e.message)) return "NOT_FOUND";
  return null;
}

/**
 * Fallback for route error boundaries. Known server errors (our `fail()` codes) show their own
 * message; anything else gets a generic one and a retry. Auth errors send the user to sign in.
 */
export function ErrorState({ error, retry, home, signIn }: { error: unknown; retry: () => void; home: string; signIn: string }) {
  const code = codeOf(error);
  useEffect(() => {
    if (!code) console.error(error);
  }, [error, code]);

  const notFound = code === "NOT_FOUND";
  const signedOut = code === "UNAUTHENTICATED";
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center rounded-2xl border bg-white px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
        <TriangleAlert className="size-6" />
      </span>
      <h1 className="mt-4 text-lg font-semibold text-navy-900">{notFound ? "We couldn't find that" : signedOut ? "Please sign in again" : "Something went wrong"}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {signedOut
          ? "Your session ended. Sign in to carry on where you left off."
          : notFound
            ? errorMessage(error, "The link may be wrong or out of date, or you may not have access to it.")
            : errorMessage(error, "This page didn't load. It's usually a brief connection problem; trying again normally fixes it.")}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {signedOut ? (
          <Button asChild className="bg-emerald-600 text-white hover:bg-emerald-700">
            <Link href={signIn}>Sign in</Link>
          </Button>
        ) : (
          <>
            {!notFound && (
              <Button onClick={() => retry()} className="bg-emerald-600 text-white hover:bg-emerald-700">
                <RotateCcw className="size-4" /> Try again
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href={home}>Go to overview</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
