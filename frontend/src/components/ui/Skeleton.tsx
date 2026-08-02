import { cn } from "../../lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton rounded-xl", className)} />;
}

/** Full-page skeleton (dashboard / list pages) with a realistic card layout. */
export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="animate-fade-in space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-3xl" />
        ))}
      </div>
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="glass flex items-center gap-4 rounded-3xl p-4">
          <Skeleton className="size-16 shrink-0 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Skeleton for the analysis results page. */
export function ResultsSkeleton() {
  return (
    <div className="animate-fade-in grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
      <div className="space-y-4">
        <Skeleton className="aspect-square w-full rounded-3xl" />
        <Skeleton className="h-28 rounded-3xl" />
      </div>
      <div className="space-y-4">
        <Skeleton className="h-6 w-24 rounded-full" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-56 rounded-3xl" />
        <Skeleton className="h-40 rounded-3xl" />
      </div>
    </div>
  );
}
