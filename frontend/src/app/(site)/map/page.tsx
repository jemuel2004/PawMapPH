import type { Metadata } from "next";
import { LazyExploreMap } from "@/components/map/lazy";
import type { LayerKey } from "@/components/map/explore-map";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { api, qs } from "@/services/api-client";

export const metadata: Metadata = {
  title: "Animal map",
  description: "Explore wildlife records, rescue cases, lost and found pets, shelters and veterinary services across the Philippines.",
};

const LAYERS: LayerKey[] = ["observations", "rescues", "lostfound", "shelters", "services"];

export default async function MapPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const { categories, species } = await api<{ categories: { id: number; name: string }[]; species: { id: number; label: string } | null }>(
    `/api/public/map-filters${qs({ species: getParam(sp, "species") })}`,
  );

  // ?layer=services shows one layer; ?layers=rescues,shelters shows several.
  const only = (getParam(sp, "layers") ?? getParam(sp, "layer"))?.split(",").filter((l): l is LayerKey => LAYERS.includes(l as LayerKey));
  const initialLayers = only?.length ? Object.fromEntries(LAYERS.map((l) => [l, only.includes(l)])) : species ? { rescues: false, lostfound: false, shelters: false, services: false } : undefined;
  // ?at=lng,lat,zoom (a spot clicked on a preview map) opens there, if it's within the area the map covers.
  const [lng, lat, z] = (getParam(sp, "at") ?? "").split(",").map(Number);
  const initialView = lng >= 108 && lng <= 136 && lat >= -4 && lat <= 28 && Number.isFinite(z)
    ? { center: [lng, lat] as [number, number], zoom: Math.min(Math.max(z, 4), 17) }
    : undefined;

  return (
    // Fills the screen under the header and above the phone tab bar.
    <div className="h-[calc(100dvh_-_var(--site-header)_-_var(--mobile-bottom-ui,0px)_-_env(safe-area-inset-top))] px-3 pb-1 pt-2 sm:px-6 lg:pb-3 lg:pt-3">
      <h1 className="sr-only">Animal map of the Philippines</h1>
      <div className="h-full overflow-hidden rounded-2xl border border-border shadow-sm">
        <LazyExploreMap categories={categories} initialLayers={initialLayers} initialSpecies={species} initialView={initialView} />
      </div>
    </div>
  );
}
