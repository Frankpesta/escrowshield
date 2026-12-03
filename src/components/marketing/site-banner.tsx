"use client";

import { useQuery } from "convex/react";
import { Info } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { cn } from "@/lib/utils";

/** Admin-set site banner (Platform settings). Renders nothing until loaded, so it never shifts the static shell. */
export function SiteBanner() {
  const p = useQuery(api.platform.status);
  if (!p?.banner) return null;
  const warn = p.banner.tone === "warning";
  return (
    <div
      role="status"
      className={cn(
        "flex items-center justify-center gap-2 px-4 py-2 text-center text-sm",
        warn ? "bg-amber-100 text-amber-950" : "bg-navy-900 text-white",
      )}
    >
      <Info className="size-4 shrink-0" />
      <p>{p.banner.text}</p>
    </div>
  );
}
