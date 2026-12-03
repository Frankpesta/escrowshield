import { Suspense } from "react";
import { KycQueue } from "@/components/admin/kyc/kyc-queue";

export const metadata = { title: "KYC reviews" };

export default function AdminKycPage() {
  return (
    <Suspense>
      <KycQueue />
    </Suspense>
  );
}
