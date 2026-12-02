import { Suspense } from "react";
import { TxAdminList } from "@/components/admin/money/tx-admin-list";

export const metadata = { title: "Transactions" };

export default function AdminTransactionsPage() {
  return (
    <Suspense>
      <TxAdminList />
    </Suspense>
  );
}
