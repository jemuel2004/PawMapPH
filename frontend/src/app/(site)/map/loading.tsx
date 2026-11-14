import { Skeleton } from "@/components/ui/layout-bits";

/** The map page's frame while its filters load. */
export default function Loading() {
  return (
    <div className="h-[calc(100dvh_-_var(--site-header)_-_var(--mobile-bottom-ui,0px)_-_env(safe-area-inset-top))] px-3 pb-1 pt-2 sm:px-6 lg:pb-3 lg:pt-3" role="status" aria-label="Loading the map">
      <Skeleton className="h-full w-full rounded-2xl" />
    </div>
  );
}
