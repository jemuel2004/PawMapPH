import type { Metadata } from "next";
import { TriangleAlert } from "lucide-react";
import { FormCard, PageIntro } from "@/components/shared/page-intro";
import { requirePermission } from "@/services/auth";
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
  const user = await requirePermission("reporting.create");
  const point = initialPoint(await searchParams);
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <PageIntro
        className="mb-6"
        title="Report an animal in need"
        description="Tell us what you saw and where. A coordinator reviews it and assigns the nearest available rescuer."
      />
      <div className="mb-6 flex gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3.5 text-sm text-warning-foreground">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">Bitten, or is the animal aggressive?</p>
          <p className="mt-0.5 opacity-90">
            Keep your distance and call your barangay or local animal control first. For wild animals, contact the DENR
            office (CENRO) in your area.
          </p>
        </div>
      </div>
      <FormCard>
        <ReportForm defaultName={user.fullName} defaultPhone={user.phone ?? ""} initialPoint={point} />
      </FormCard>
    </div>
  );
}
