import { Suspense } from "react";
import { SettingsPage } from "@/components/app/settings/settings-page";

export const metadata = { title: "Settings" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SettingsPage />
    </Suspense>
  );
}
