import { Suspense } from "react";
import { ReportsAdmin } from "@/components/admin/platform/reports-admin";

export const metadata = { title: "Reports" };

export default function Page() {
  return (
    <Suspense>
      <ReportsAdmin />
    </Suspense>
  );
}
