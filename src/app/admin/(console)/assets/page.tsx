import { Suspense } from "react";
import { AssetsAdmin } from "@/components/admin/platform/assets-fees-admin";

export const metadata = { title: "Crypto assets" };

export default function Page() {
  return (
    <Suspense>
      <AssetsAdmin />
    </Suspense>
  );
}
