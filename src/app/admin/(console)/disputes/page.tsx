import { Suspense } from "react";
import { DisputeQueue } from "@/components/admin/money/disputes-admin";

export const metadata = { title: "Disputes" };

export default function AdminDisputesPage() {
  return (
    <Suspense>
      <DisputeQueue />
    </Suspense>
  );
}
