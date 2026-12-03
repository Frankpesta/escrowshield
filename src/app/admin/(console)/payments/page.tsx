import { Suspense } from "react";
import { PaymentQueue } from "@/components/admin/money/payment-queue";

export const metadata = { title: "Payment confirmations" };

export default function AdminPaymentsPage() {
  return (
    <Suspense>
      <PaymentQueue />
    </Suspense>
  );
}
