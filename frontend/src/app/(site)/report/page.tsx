import type { Metadata } from "next";
import { TriangleAlert } from "lucide-react";
import { requireUser } from "@/services/auth";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { PH_BOUNDS } from "@pawmap/shared/constants";
import { ReportForm } from "./report-form";

export const metadata: Metadata = { title: "Report an animal in need" };

/** A pin dropped on the map ("Report a rescue here") arrives as ?lat=&lng=. */
function initialPoint(sp: SearchParams) {
  const lat = Number(getParam(sp, "lat"));
  const lng = Number(getParam(sp, "lng"));
  const inside = lat >= PH_BOUNDS.minLat && lat <= PH_BOUNDS.maxLat && lng >= PH_BOUNDS.minLng && lng <= PH_BOUNDS.maxLng;
  return Number.isFinite(lat) && Number.isFinite(lng) && inside ? { lat, lng } : null;
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const point = initialPoint(await searchParams);
  return (
    <div className="rise mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="text-3xl font-bold sm:text-4xl">Report an animal in need</h1>
      <p className="mt-2 max-w-2xl text-base text-muted-foreground sm:text-lg">
        Tell us what you saw and where. A coordinator reviews it and assigns the nearest available rescuer.
      </p>
      <div className="mt-6 flex gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3.5 text-sm text-warning-foreground">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">Bitten, or is the animal aggressive?</p>
          <p className="mt-0.5 opacity-90">
            Keep your distance and call your barangay or local animal control first. For wild animals, contact the DENR
            office (CENRO) in your area.
          </p>
        </div>
      </div>
      <div className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-8 [&>form]:mt-0">
        <ReportForm defaultName={user.fullName} defaultPhone={user.phone ?? ""} initialPoint={point} />
      </div>
    </div>
  );
}
