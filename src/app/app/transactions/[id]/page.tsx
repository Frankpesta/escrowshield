import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TxDetail } from "@/components/app/tx/tx-detail";

export const metadata = { title: "Transaction" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function TransactionPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
      <TxDetail />
    </Suspense>
  );
}
