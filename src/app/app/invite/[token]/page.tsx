import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { InviteLanding } from "@/components/app/tx/invite-landing";

export const metadata = { title: "Escrow invite" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function InvitePage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-2xl rounded-2xl" />}>
      <InviteLanding />
    </Suspense>
  );
}
