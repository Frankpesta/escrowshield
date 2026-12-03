import { Suspense } from "react";
import { UserDetail } from "@/components/admin/platform/users-admin";

export const metadata = { title: "User" };

export default function Page() {
  return (
    <Suspense>
      <UserDetail />
    </Suspense>
  );
}
