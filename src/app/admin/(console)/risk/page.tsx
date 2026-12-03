import { Suspense } from "react";
import { RiskAdmin } from "@/components/admin/money/risk-admin";

export const metadata = { title: "Risk & watchlist" };

export default function AdminRiskPage() {
  return (
    <Suspense>
      <RiskAdmin />
    </Suspense>
  );
}
