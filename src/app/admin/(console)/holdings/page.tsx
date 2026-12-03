import { Suspense } from "react";
import { Holdings } from "@/components/admin/money/holdings";

export const metadata = { title: "Holdings" };

export default function AdminHoldingsPage() {
  return (
    <Suspense>
      <Holdings />
    </Suspense>
  );
}
