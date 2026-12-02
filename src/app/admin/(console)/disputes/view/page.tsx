import { Suspense } from "react";
import { DisputeWorkspace } from "@/components/admin/money/disputes-admin";

export const metadata = { title: "Dispute" };

export default function AdminDisputePage() {
  return (
    <Suspense>
      <DisputeWorkspace />
    </Suspense>
  );
}
