"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/layout-bits";

const fallback = () => <Skeleton className="h-full min-h-48 w-full rounded-none" />;

// MapLibre touches browser APIs, so maps render on the client only.
export const LazyExploreMap = dynamic(() => import("./explore-map").then((m) => m.ExploreMap), { ssr: false, loading: fallback });
export const LazyLocationPicker = dynamic(() => import("./location-picker").then((m) => m.LocationPicker), {
  ssr: false,
  loading: () => <Skeleton className="h-72 w-full" />,
});
export const LazyPointMap = dynamic(() => import("./point-map").then((m) => m.PointMap), { ssr: false, loading: fallback });
export const LazyChoroplethMap = dynamic(() => import("./choropleth-map").then((m) => m.ChoroplethMap), { ssr: false, loading: fallback });
export const LazyPreviewMap = dynamic(() => import("./preview-map").then((m) => m.PreviewMap), { ssr: false, loading: fallback });
export const LazyResultsMap = dynamic(() => import("./results-map").then((m) => m.ResultsMap), { ssr: false, loading: fallback });
