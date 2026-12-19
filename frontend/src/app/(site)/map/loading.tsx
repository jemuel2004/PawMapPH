import { WakingNote } from "@/components/shared/loading-screen";
import { Skeleton } from "@/components/ui/layout-bits";
import { MapFrame } from "./map-frame";

/** The map page's frame while its filters load. */
export default function Loading() {
  return (
    <MapFrame>
      <div role="status" aria-label="Loading the map" className="h-full">
        <Skeleton className="h-full w-full rounded-none" />
        <WakingNote />
      </div>
    </MapFrame>
  );
}
