"use client";

import { ErrorState } from "@/components/shared/error-state";

/** Error boundary for the admin console: the shell stays in place. */
export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorState error={error} retry={retry} home="/admin" signIn="/admin/login" />;
}
