import { Suspense } from "react";
import { HelpPage } from "@/components/app/help-page";

export const metadata = { title: "Help" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <HelpPage />
    </Suspense>
  );
}
