import { Suspense } from "react";
import { KycReview } from "@/components/admin/kyc/kyc-review";

export const metadata = { title: "Review KYC submission" };

export default function AdminKycReviewPage() {
  return (
    <Suspense>
      <KycReview />
    </Suspense>
  );
}
