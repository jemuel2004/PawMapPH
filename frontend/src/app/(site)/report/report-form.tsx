"use client";

import { Beef, Bird, Cat, Dog, PawPrint, Turtle } from "lucide-react";
import { useState } from "react";
import { submitRescueReport } from "@/actions/rescues";
import { ChoiceCards } from "@/components/forms/choice-cards";
import { SpeciesSearch } from "@/components/forms/combobox";
import { PhotoUploader } from "@/components/forms/photo-uploader";
import { useActionForm } from "@/hooks/use-action-form";
import { LazyLocationPicker } from "@/components/map/lazy";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, Input, Select, Textarea } from "@/components/ui/form-controls";
import { RESCUE_SITUATIONS, type RescueAnimalType, type Urgency } from "@pawmap/shared/constants";

const ANIMALS: { value: RescueAnimalType; label: string; icon: typeof Dog }[] = [
  { value: "dog", label: "Dog", icon: Dog },
  { value: "cat", label: "Cat", icon: Cat },
  { value: "bird", label: "Bird", icon: Bird },
  { value: "wildlife", label: "Wildlife", icon: Turtle },
  { value: "livestock", label: "Livestock", icon: Beef },
  { value: "other", label: "Other", icon: PawPrint },
];

const URGENCY: { value: Urgency; label: string; description: string }[] = [
  { value: "low", label: "Low", description: "Healthy-looking stray, no immediate danger" },
  { value: "medium", label: "Medium", description: "Needs help in the next day or so" },
  { value: "high", label: "High", description: "Injured, sick or in danger" },
  { value: "critical", label: "Critical", description: "Life-threatening, needs help now" },
];

export function ReportForm({
  defaultName,
  defaultPhone,
  initialPoint,
}: {
  defaultName: string;
  defaultPhone: string;
  initialPoint?: { lat: number; lng: number } | null;
}) {
  const [animal, setAnimal] = useState<RescueAnimalType | "">("");
  const [urgency, setUrgency] = useState<Urgency | "">("");
  const [species, setSpecies] = useState<{ id: number; label: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(submitRescueReport);

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-8" noValidate>
      <FieldGroup title="What did you see?" description="Choose the closest match. You can add details below.">
        <Field label="Type of animal" required error={undefined}>
          <ChoiceCards name="animalType" ariaLabel="Type of animal" options={ANIMALS} value={animal} onChange={setAnimal} columns={6} error={errors.animalType} />
        </Field>
        {animal === "wildlife" && (
          <Field label="Species, if you know it" optional hint="Leave blank if unsure. Rescuers will identify it.">
            <SpeciesSearch
              selected={species?.label}
              onSelect={(s) => setSpecies({ id: s.id, label: s.common_name ?? s.scientific_name })}
              onClear={() => setSpecies(null)}
              placeholder="e.g. Philippine eagle-owl, pawikan"
            />
            <input type="hidden" name="speciesId" value={species?.id ?? ""} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <Field label="What's happening?" htmlFor="situation" required error={errors.situation}>
            <Select {...field("situation")} defaultValue="">
              <option value="" disabled>Choose one</option>
              {Object.entries(RESCUE_SITUATIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="How many?" htmlFor="animalCount" required error={errors.animalCount}>
            <Input {...field("animalCount")} type="number" min={1} max={500} defaultValue={1} inputMode="numeric" />
          </Field>
        </div>
        <Field label="How urgent is it?" required>
          <ChoiceCards name="urgency" ariaLabel="Urgency" options={URGENCY} value={urgency} onChange={setUrgency} columns={4} error={errors.urgency} />
        </Field>
      </FieldGroup>

      <FieldGroup title="Where is it?" description="Drag the pin to the exact spot. The public map only shows an approximate area.">
        <LazyLocationPicker defaultValue={initialPoint} error={errors.latitude ?? errors.longitude} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Street or area" htmlFor="address" optional error={errors.address}>
            <Input {...field("address")} placeholder="e.g. Mabini St. corner Rizal Ave." autoComplete="street-address" />
          </Field>
          <Field label="Nearby landmark" htmlFor="landmark" optional error={errors.landmark}>
            <Input {...field("landmark")} placeholder="e.g. beside the barangay hall" />
          </Field>
        </div>
      </FieldGroup>

      <FieldGroup title="Describe the situation" description="Condition, behavior, and anything that helps rescuers find the animal.">
        <Field label="Description" htmlFor="description" required error={errors.description} hint="At least 15 characters.">
          <Textarea {...field("description")} rows={5} maxLength={2000} placeholder="e.g. Brown dog limping on the left front leg, hiding under a parked jeep. Friendly but scared." />
        </Field>
        <Field label="Photos" optional hint="Clear photos help rescuers prepare the right equipment.">
          <PhotoUploader entity="rescue_report" onBusyChange={setUploading} cover />
        </Field>
      </FieldGroup>

      <FieldGroup title="How can rescuers reach you?" description="Only the administrator and the assigned rescuer see this.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name" htmlFor="contactName" required error={errors.contactName}>
            <Input {...field("contactName")} defaultValue={defaultName} autoComplete="name" />
          </Field>
          <Field label="Mobile number" htmlFor="contactPhone" required error={errors.contactPhone}>
            <Input {...field("contactPhone")} defaultValue={defaultPhone} type="tel" inputMode="tel" autoComplete="tel" placeholder="0917 123 4567" />
          </Field>
        </div>
      </FieldGroup>

      <div className="flex flex-col-reverse items-stretch gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-end">
        {uploading && <p className="text-sm text-muted-foreground sm:mr-auto">Waiting for photos to finish uploading…</p>}
        <Button type="submit" variant="accent" size="lg" loading={pending} disabled={uploading}>
          {pending ? "Submitting…" : "Submit report"}
        </Button>
      </div>
    </form>
  );
}
