import { ConvexError } from "convex/values";

/** User-facing message from a failed Convex call (our `fail()` puts { code, message } in data). */
export function errorMessage(e: unknown, fallback = "Something went wrong. Please try again."): string {
  if (e instanceof ConvexError) {
    const data = e.data as { message?: string } | string;
    if (typeof data === "string") return data;
    if (data?.message) return data.message;
  }
  return fallback;
}
