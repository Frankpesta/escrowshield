import { Suspense } from "react";
import { TxAdminDetail } from "@/components/admin/money/tx-admin-detail";

export const metadata = { title: "Transaction" };

export default function AdminTransactionPage() {
  return (
    <Suspense>
      <TxAdminDetail />
    </Suspense>
  );
}
