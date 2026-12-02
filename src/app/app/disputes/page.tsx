import { DisputesList } from "@/components/app/disputes-list";

export const metadata = { title: "Disputes" };

/** Client-rendered behind the session; opted out of instant-navigation validation (see app/layout.tsx). */
export const instant = false;

export default function Page() {
  return <DisputesList />;
}
