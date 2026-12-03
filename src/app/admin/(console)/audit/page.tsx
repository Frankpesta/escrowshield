import { Suspense } from "react";
import { AuditLog } from "@/components/admin/money/audit-log";

export const metadata = { title: "Audit log" };

export default function AdminAuditPage() {
  return (
    <Suspense>
      <AuditLog />
    </Suspense>
  );
}
