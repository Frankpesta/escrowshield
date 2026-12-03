import { Suspense } from "react";
import { SupportAdmin } from "@/components/admin/platform/support-admin";

export const metadata = { title: "Support tickets" };

export default function Page() {
  return (
    <Suspense>
      <SupportAdmin />
    </Suspense>
  );
}
