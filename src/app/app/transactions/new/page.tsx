import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { NewTransactionWizard } from "@/components/app/tx/new-transaction-wizard";

export const metadata = { title: "New transaction" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function NewTransactionPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[560px] w-full rounded-2xl" />}>
      <NewTransactionWizard />
    </Suspense>
  );
}
