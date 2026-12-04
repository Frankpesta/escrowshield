import { BalancePage } from "@/components/app/balance-page";

export const metadata = { title: "Balance" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function Page() {
  return <BalancePage />;
}
