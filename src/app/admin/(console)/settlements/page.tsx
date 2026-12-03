import { Suspense } from "react";
import { SettlementsList } from "@/components/admin/money/settlements-list";

export const metadata = { title: "Settlements" };

export default function AdminSettlementsPage() {
  return (
    <Suspense>
      <SettlementsList />
    </Suspense>
  );
}
