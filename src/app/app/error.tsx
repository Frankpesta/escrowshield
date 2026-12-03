"use client";

import { ErrorState } from "@/components/shared/error-state";

/** Error boundary for the dashboard: the shell (sidebar, header) stays in place. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorState error={error} retry={retry} home="/app" signIn="/login" />;
}
