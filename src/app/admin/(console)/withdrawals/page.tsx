import { Suspense } from "react";
import { WithdrawalsAdmin } from "@/components/admin/platform/withdrawals-admin";

export const metadata = { title: "Withdrawals" };

export default function Page() {
  return (
    <Suspense>
      <WithdrawalsAdmin />
    </Suspense>
  );
}
