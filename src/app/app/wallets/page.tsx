import { WalletsPage } from "@/components/app/wallets/wallets-page";

export const metadata = { title: "Payout wallets" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function Page() {
  return <WalletsPage />;
}
