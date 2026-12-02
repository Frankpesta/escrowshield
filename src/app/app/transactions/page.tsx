import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TxList } from "@/components/app/tx/tx-list";

export const metadata = { title: "Transactions" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function TransactionsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
      <TxList />
    </Suspense>
  );
}
