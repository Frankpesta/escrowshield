import { Suspense } from "react";
import { SettleQueue } from "@/components/admin/money/settle-queue";

export const metadata = { title: "Release & refunds" };

export default function AdminQueuePage() {
  return (
    <Suspense>
      <SettleQueue />
    </Suspense>
  );
}
