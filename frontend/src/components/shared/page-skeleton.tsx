import { Skeleton } from "@/components/ui/layout-bits";
import { WakingNote } from "./loading-screen";

/**
 * Placeholder shown while a dashboard page loads: the same header, stat strip
 * and list rhythm as real pages, so content replaces it without the layout
 * jumping.
 */
export function PageSkeleton({ stats = true, rows = 6 }: { stats?: boolean; rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="animate-fade-in">
      <div className="mb-7 space-y-2.5">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-2.5 bg-surface px-5 py-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-16" />
            </div>
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-3.5"><Skeleton className="h-5 w-40" /></div>
        <ul className="divide-y divide-border">
          {Array.from({ length: rows }, (_, i) => (
            <li key={i} className="flex items-center gap-3 px-5 py-3.5">
              <Skeleton className="size-10 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4" style={{ width: `${55 - (i % 3) * 10}%` }} />
                <Skeleton className="h-3.5 w-1/3" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </li>
          ))}
        </ul>
      </div>
      <WakingNote />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/** Placeholder for the public list pages: title, filter row and a grid of photo cards. */
export function CardGridSkeleton({ cards = 8 }: { cards?: number }) {
  return (
    <div role="status" aria-label="Loading" className="animate-fade-in">
      <div className="mb-8 space-y-3">
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-6 w-[32rem] max-w-full" />
      </div>
      <div className="mb-5 flex flex-wrap gap-2.5">
        <Skeleton className="h-10 w-full rounded-lg sm:w-72" />
        <Skeleton className="hidden h-10 w-40 rounded-lg sm:block" />
        <Skeleton className="hidden h-10 w-40 rounded-lg sm:block" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-2xl border border-border bg-surface">
            <Skeleton className="aspect-[4/3] w-full rounded-none" style={{ animationDelay: `${i * 70}ms` }} />
            <div className="space-y-2.5 p-4">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3.5 w-2/3" />
            </div>
          </div>
        ))}
      </div>
      <WakingNote />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
