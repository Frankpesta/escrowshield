import { Suspense } from "react";
import { FeesAdmin } from "@/components/admin/platform/assets-fees-admin";

export const metadata = { title: "Fees" };

export default function Page() {
  return (
    <Suspense>
      <FeesAdmin />
    </Suspense>
  );
}
