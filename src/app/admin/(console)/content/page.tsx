import { Suspense } from "react";
import { ContentAdmin } from "@/components/admin/platform/content-admin";

export const metadata = { title: "Content" };

export default function Page() {
  return (
    <Suspense>
      <ContentAdmin />
    </Suspense>
  );
}
