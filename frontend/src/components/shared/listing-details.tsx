import type { ServiceFormValues, ShelterFormValues } from "@/components/forms/listing-forms";
import { LazyPointMap } from "@/components/map/lazy";
import { DescriptionList } from "@/components/ui/layout-bits";
import { labelOf } from "@/utils";
import { ORG_TYPE_LABELS, PET_TYPES, SERVICE_TYPE_LABELS, SHELTER_SERVICE_LABELS, VET_OFFERING_LABELS } from "@pawmap/shared/constants";
import { formatNumber } from "@pawmap/shared/format";

const list = (labels: Record<string, string>, keys: string[] | undefined) => (keys?.length ? keys.map((k) => labelOf(labels, k)).join(", ") : null);

const website = (url: string | null | undefined) =>
  url ? <a href={url} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">{url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a> : null;

const contact = (v: ShelterFormValues | ServiceFormValues) => [
  { label: "Address", value: v.address, wide: true },
  { label: "Phone", value: v.phone },
  { label: "Email", value: v.email },
  { label: "Website", value: website(v.website) },
  { label: "Facebook page", value: website(v.facebook_url) },
  { label: "Opening hours", value: v.operating_hours, wide: true },
];

function Place({ v }: { v: ShelterFormValues | ServiceFormValues }) {
  return v.latitude != null && v.longitude != null ? <LazyPointMap lat={v.latitude} lng={v.longitude} className="mb-5 h-56" /> : null;
}

/** What the shelter form holds, for people who can see a shelter but not change it. */
export function ShelterDetails({ v }: { v: ShelterFormValues }) {
  return (
    <>
      <Place v={v} />
      <DescriptionList items={[
        { label: "Type", value: labelOf(ORG_TYPE_LABELS, v.org_type) },
        { label: "Capacity", value: v.capacity_total ? `${formatNumber(v.capacity_total)} animals` : null },
        { label: "About", value: v.description, wide: true },
        ...contact(v),
        { label: "Services offered", value: list(SHELTER_SERVICE_LABELS, v.services), wide: true },
        { label: "Animals cared for", value: list(PET_TYPES, v.animals_accepted) },
        { label: "New animals", value: v.accepts_intake ? "Accepting" : "Not accepting now" },
      ]} />
    </>
  );
}

/** What the service form holds, for people who can see a listing but not change it. */
export function ServiceDetails({ v }: { v: ServiceFormValues }) {
  return (
    <>
      <Place v={v} />
      <DescriptionList items={[
        { label: "Type", value: labelOf(SERVICE_TYPE_LABELS, v.service_type) },
        { label: "Listing", value: v.is_active === false ? "Closed" : "Active" },
        { label: "About", value: v.description, wide: true },
        ...contact(v),
        { label: "Services", value: list(VET_OFFERING_LABELS, v.services_offered), wide: true },
        { label: "Open 24 hours", value: v.is_24_hours ? "Yes" : "No" },
        { label: "Handles emergencies", value: v.emergency_services ? "Yes" : "No" },
      ]} />
    </>
  );
}
