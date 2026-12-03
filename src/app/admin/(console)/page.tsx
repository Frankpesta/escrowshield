import { Suspense } from "react";
import { AdminOverview } from "@/components/admin/money/admin-overview";

export default function AdminOverviewPage() {
  return (
    <Suspense>
      <AdminOverview />
    </Suspense>
  );
}
