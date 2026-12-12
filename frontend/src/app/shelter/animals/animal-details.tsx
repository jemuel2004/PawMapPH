import { AGE_GROUP_LABELS, CONDITION_LABELS, SEX_LABELS, SIZE_LABELS } from "@pawmap/shared/constants";
import { formatDate } from "@pawmap/shared/format";
import { DescriptionList } from "@/components/ui/layout-bits";
import { labelOf } from "@/utils";
import type { AnimalValues } from "./animal-form";

const known = (v: boolean | null) => (v === null ? "Not known" : v ? "Yes" : "No");

/** What the animal form holds, for people who can see an animal's record but not change it. */
export function AnimalDetails({ animal: a, photos }: { animal: AnimalValues; photos: string[] }) {
  const health = [a.vaccinated && "vaccinated", a.dewormed && "dewormed", a.neutered && "spayed or neutered"].filter(Boolean).join(", ");
  return (
    <>
      {photos.length > 0 && (
        <div className="mb-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {photos.map((id, i) => (
            <a key={id} href={`/api/files/${id}`} target="_blank" rel="noreferrer" className="overflow-hidden rounded-md border border-border">
              {/* eslint-disable-next-line @next/next/no-img-element -- stored photos are already sized */}
              <img src={`/api/files/${id}`} alt={`${a.name}, photo ${i + 1}`} className="aspect-square w-full object-cover" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <DescriptionList columns={3} items={[
        { label: "Breed or mix", value: a.breed },
        { label: "Sex", value: labelOf(SEX_LABELS, a.sex) },
        { label: "Age group", value: labelOf(AGE_GROUP_LABELS, a.age_group) },
        { label: "Estimated birth date", value: a.estimated_birth && formatDate(a.estimated_birth) },
        { label: "Size", value: a.size && labelOf(SIZE_LABELS, a.size) },
        { label: "Color and markings", value: a.color },
        { label: "Weight", value: a.weight_kg && `${Number(a.weight_kg)} kg` },
        { label: "Tag or shelter ID", value: a.code },
        { label: "Microchip number", value: a.microchip_id },
        { label: "Condition", value: labelOf(CONDITION_LABELS, a.condition) },
        { label: "Care received", value: health && health.charAt(0).toUpperCase() + health.slice(1) },
        { label: "Good with children", value: known(a.good_with_kids) },
        { label: "Good with dogs", value: known(a.good_with_dogs) },
        { label: "Good with cats", value: known(a.good_with_cats) },
        { label: "Temperament", value: a.temperament, wide: true },
        { label: "Intake notes", value: a.intake_notes, wide: true },
        { label: "Medical notes", value: a.medical_notes, wide: true },
      ]} />
    </>
  );
}
