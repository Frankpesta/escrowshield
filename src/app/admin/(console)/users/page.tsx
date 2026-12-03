import { Suspense } from "react";
import { UsersList } from "@/components/admin/platform/users-admin";

export const metadata = { title: "Users" };

export default function Page() {
  return (
    <Suspense>
      <UsersList />
    </Suspense>
  );
}
