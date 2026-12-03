import { Suspense } from "react";
import { TeamAdmin } from "@/components/admin/platform/team-admin";

export const metadata = { title: "Admin team" };

export default function Page() {
  return (
    <Suspense>
      <TeamAdmin />
    </Suspense>
  );
}
