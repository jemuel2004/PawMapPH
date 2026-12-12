import type { Metadata } from "next";
import { LAYER_KEYS, type LayerKey } from "@/components/map/explore-layers";
import { LazyExploreMap } from "@/components/map/lazy";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { offers } from "@pawmap/shared/permissions";
import { api, qs } from "@/services/api-client";
import { getCurrentUser } from "@/services/auth";
import { MapFrame } from "./map-frame";

export const metadata: Metadata = {
  title: "Animal map",
  description: "Explore wildlife records, rescue cases, lost and found pets, shelters and veterinary services across the Philippines.",
};

export default async function MapPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const [{ categories, species }, user] = await Promise.all([
    api<{ categories: { id: number; name: string }[]; species: { id: number; label: string } | null }>(
      `/api/public/map-filters${qs({ species: getParam(sp, "species") })}`,
    ),
    getCurrentUser(),
  ]);

  // ?layer=services shows one layer; ?layers=rescues,shelters shows several.
  const only = (getParam(sp, "layers") ?? getParam(sp, "layer"))?.split(",").filter((l): l is LayerKey => LAYER_KEYS.includes(l as LayerKey));
  const initialLayers = only?.length ? Object.fromEntries(LAYER_KEYS.map((l) => [l, only.includes(l)])) : species ? { rescues: false, lostfound: false, shelters: false, services: false } : undefined;
  // ?at=lng,lat,zoom (a spot clicked on a preview map) opens there, if it's within the area the map covers.
  const [lng, lat, z] = (getParam(sp, "at") ?? "").split(",").map(Number);
  const initialView = lng >= 108 && lng <= 136 && lat >= -4 && lat <= 28 && Number.isFinite(z)
    ? { center: [lng, lat] as [number, number], zoom: Math.min(Math.max(z, 4), 17) }
    : undefined;

  return (
    <MapFrame>
      <h1 className="sr-only">Animal map of the Philippines</h1>
      <LazyExploreMap
        categories={categories}
        initialLayers={initialLayers}
        initialSpecies={species}
        initialView={initialView}
        may={{ report: offers(user, "reporting.create"), correct: offers(user, "corrections.create") }}
      />
    </MapFrame>
  );
}
