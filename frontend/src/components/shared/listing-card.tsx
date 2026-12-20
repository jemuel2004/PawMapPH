import Link from "next/link";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { AGE_GROUP_LABELS, SEX_LABELS } from "@pawmap/shared/constants";
import { formatPeso } from "@pawmap/shared/format";
import type { ListingCard as Listing } from "@pawmap/shared/types";
import { labelOf } from "@/utils";

/** Card classes shared by every photo card on the public site. */
export const photoCard = "card-hover flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xs";

/** `heading`: the level of the name, one below whatever introduces the cards. */
export function ListingCard({ listing, heading: Heading = "h3" }: { listing: Listing; heading?: "h2" | "h3" }) {
  return (
    <Link href={`/adopt/${listing.id}`} className={photoCard}>
      <div className="relative">
        <AnimalPhoto photoId={listing.photo_id} type={listing.animal_type} alt={listing.name} className="aspect-[4/3] w-full" />
        <span className="tabular absolute right-2.5 top-2.5 rounded-full bg-surface/95 px-2.5 py-1 text-xs font-semibold shadow-sm">
          {formatPeso(listing.adoption_fee)}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <Heading className="line-clamp-2 text-base font-semibold">{listing.name}</Heading>
        <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
          {[listing.breed, labelOf(SEX_LABELS, listing.sex), labelOf(AGE_GROUP_LABELS, listing.age_group)].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-auto line-clamp-2 pt-2.5 text-xs text-subtle-foreground">
          {listing.shelter_name}
          {listing.city_name ? `, ${listing.city_name}` : ""}
        </p>
      </div>
    </Link>
  );
}
