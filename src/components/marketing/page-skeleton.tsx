import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder shown for an instant while a dynamic marketing page resolves its params. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="bg-hero">
        <div className="mx-auto max-w-7xl space-y-5 px-5 py-20 lg:px-8">
          <Skeleton className="h-4 w-40 bg-white/10" />
          <Skeleton className="h-12 w-full max-w-2xl bg-white/10" />
          <Skeleton className="h-5 w-full max-w-xl bg-white/10" />
        </div>
      </div>
      <div className="mx-auto max-w-7xl space-y-4 px-5 py-16 lg:px-8">
        <Skeleton className="h-6 w-72" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    </div>
  );
}
