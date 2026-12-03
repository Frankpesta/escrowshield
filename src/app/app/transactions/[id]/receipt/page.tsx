import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ReceiptPage } from "@/components/app/receipt/receipt-page";

export const metadata = { title: "Receipt" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[640px] w-full max-w-3xl rounded-2xl" />}>
      <ReceiptPage />
    </Suspense>
  );
}
