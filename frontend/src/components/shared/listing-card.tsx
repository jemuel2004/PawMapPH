import Link from "next/link";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { AGE_GROUP_LABELS, SEX_LABELS } from "@pawmap/shared/constants";
import { formatPeso } from "@pawmap/shared/format";
import type { ListingCard as Listing } from "@pawmap/shared/types";
import { labelOf } from "@/utils";

/** Card classes shared by every photo card on the public site. */
export const photoCard = "card-lift group block h-full overflow-hidden rounded-2xl border border-border bg-surface shadow-xs";

export function ListingCard({ listing }: { listing: Listing }) {
  return (
    <Link href={`/adopt/${listing.id}`} className={photoCard}>
      <div className="relative overflow-hidden">
        <AnimalPhoto photoId={listing.photo_id} type={listing.animal_type} alt={listing.name} className="card-media aspect-[4/3] w-full" />
        <span className="tabular absolute right-2.5 top-2.5 rounded-full bg-surface/95 px-2.5 py-1 text-xs font-semibold shadow-sm">
          {formatPeso(listing.adoption_fee)}
        </span>
      </div>
      <div className="p-3.5 sm:p-4">
        <h3 className="truncate text-base font-semibold">{listing.name}</h3>
        <p className="mt-0.5 truncate text-sm text-muted-foreground">
          {[listing.breed, labelOf(SEX_LABELS, listing.sex), labelOf(AGE_GROUP_LABELS, listing.age_group)].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-2.5 truncate text-xs text-subtle-foreground">
          {listing.shelter_name}
          {listing.city_name ? `, ${listing.city_name}` : ""}
        </p>
      </div>
    </Link>
  );
}
