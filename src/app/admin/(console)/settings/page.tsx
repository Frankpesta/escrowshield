import { Suspense } from "react";
import { PlatformSettings } from "@/components/admin/money/platform-settings";

export const metadata = { title: "Platform settings" };

export default function AdminSettingsPage() {
  return (
    <Suspense>
      <PlatformSettings />
    </Suspense>
  );
}
