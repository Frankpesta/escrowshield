import { LimitsPage } from "@/components/app/limits-page";

export const metadata = { title: "Account limits" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function Page() {
  return <LimitsPage />;
}
