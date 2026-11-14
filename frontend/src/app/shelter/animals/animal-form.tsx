"use client";

import { useState } from "react";
import { saveAnimal } from "@/actions/shelter";
import { PhotoUploader } from "@/components/forms/photo-uploader";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FieldGroup, Input, Select, Textarea } from "@/components/ui/form-controls";
import { AGE_GROUP_LABELS, CONDITION_LABELS, INTAKE_TYPE_LABELS, SEX_LABELS, SHELTER_ANIMAL_TYPES, SIZE_LABELS } from "@pawmap/shared/constants";
import { todayInManila } from "@pawmap/shared/format";

export type AnimalValues = {
  id: number; name: string; code: string | null; animal_type: string; breed: string | null; sex: string; age_group: string;
  estimated_birth: string | null; size: string | null; color: string | null; weight_kg: string | null; intake_date: string;
  intake_type: string; intake_notes: string | null; rescue_ref: string | null; condition: string; medical_notes: string | null;
  vaccinated: boolean; neutered: boolean; dewormed: boolean; microchip_id: string | null; temperament: string | null;
  good_with_kids: boolean | null; good_with_dogs: boolean | null; good_with_cats: boolean | null;
};

const options = (map: Record<string, string>) => Object.entries(map).map(([v, l]) => <option key={v} value={v}>{l}</option>);
const tri = (v: boolean | null | undefined) => (v === true ? "yes" : v === false ? "no" : "");

export function AnimalForm({ animal: a, photos = [], rescueRef }: { animal?: AnimalValues; photos?: { id: string; url: string }[]; rescueRef?: string }) {
  const [uploading, setUploading] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(saveAnimal);
  const goodWith = (name: string, label: string, value: boolean | null | undefined) => (
    <Field label={label} htmlFor={name}>
      <Select {...field(name)} defaultValue={tri(value)}>
        <option value="">Not known</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </Select>
    </Field>
  );
  return (
    <form onSubmit={onSubmit} className="space-y-8" noValidate>
      {a && <input type="hidden" name="id" value={a.id} />}
      <FieldGroup title="The animal">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" htmlFor="name" required error={errors.name} hint="A temporary name is fine."><Input {...field("name")} defaultValue={a?.name} maxLength={60} /></Field>
          <Field label="Animal" htmlFor="animalType" required error={errors.animalType}>
            <Select {...field("animalType")} defaultValue={a?.animal_type ?? "dog"}>{options(SHELTER_ANIMAL_TYPES)}</Select>
          </Field>
          <Field label="Breed or mix" htmlFor="breed" optional><Input {...field("breed")} defaultValue={a?.breed ?? ""} placeholder="e.g. Aspin" /></Field>
          <Field label="Sex" htmlFor="sex" required>
            <Select {...field("sex")} defaultValue={a?.sex ?? "unknown"}>{options(SEX_LABELS)}</Select>
          </Field>
          <Field label="Age group" htmlFor="ageGroup" required>
            <Select {...field("ageGroup")} defaultValue={a?.age_group ?? "adult"}>{options(AGE_GROUP_LABELS)}</Select>
          </Field>
          <Field label="Estimated birth date" htmlFor="estimatedBirth" optional error={errors.estimatedBirth}>
            <Input {...field("estimatedBirth")} type="date" max={todayInManila()} defaultValue={a?.estimated_birth ?? ""} />
          </Field>
          <Field label="Size" htmlFor="size" optional>
            <Select {...field("size")} defaultValue={a?.size ?? ""}><option value="">Not set</option>{options(SIZE_LABELS)}</Select>
          </Field>
          <Field label="Color and markings" htmlFor="color" optional><Input {...field("color")} defaultValue={a?.color ?? ""} /></Field>
          <Field label="Weight (kg)" htmlFor="weightKg" optional error={errors.weightKg}>
            <Input {...field("weightKg")} type="number" inputMode="decimal" step="0.1" min={0} defaultValue={a?.weight_kg ?? ""} />
          </Field>
          <Field label="Tag or shelter ID" htmlFor="code" optional><Input {...field("code")} defaultValue={a?.code ?? ""} /></Field>
          <Field label="Microchip number" htmlFor="microchipId" optional><Input {...field("microchipId")} defaultValue={a?.microchip_id ?? ""} /></Field>
        </div>
        <Field label="Photos" optional hint="The first photo is used on adoption listings.">
          <PhotoUploader entity="shelter_animal" max={8} existing={photos} onBusyChange={setUploading} cover />
        </Field>
      </FieldGroup>

      <FieldGroup title="Intake">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Intake date" htmlFor="intakeDate" required error={errors.intakeDate}>
            <Input {...field("intakeDate")} type="date" max={todayInManila()} defaultValue={a?.intake_date ?? todayInManila()} />
          </Field>
          <Field label="How they came in" htmlFor="intakeType" required>
            <Select {...field("intakeType")} defaultValue={a?.intake_type ?? (rescueRef ? "rescue" : "stray")}>{options(INTAKE_TYPE_LABELS)}</Select>
          </Field>
          <Field label="PawMap rescue report" htmlFor="rescueRef" optional hint="Links the animal to its rescue." error={errors.rescueRef}>
            <Input {...field("rescueRef")} defaultValue={a?.rescue_ref ?? rescueRef ?? ""} placeholder="RR-26-00012" />
          </Field>
        </div>
        <Field label="Intake notes" htmlFor="intakeNotes" optional><Textarea {...field("intakeNotes")} rows={3} defaultValue={a?.intake_notes ?? ""} placeholder="Where they were found, who brought them, first impressions." /></Field>
      </FieldGroup>

      <FieldGroup title="Health">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Condition" htmlFor="condition" required>
            <Select {...field("condition")} defaultValue={a?.condition ?? "healthy"}>{options(CONDITION_LABELS)}</Select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <Checkbox name="vaccinated" defaultChecked={a?.vaccinated} label="Vaccinated" />
          <Checkbox name="dewormed" defaultChecked={a?.dewormed} label="Dewormed" />
          <Checkbox name="neutered" defaultChecked={a?.neutered} label="Spayed or neutered" />
        </div>
        <Field label="Medical notes" htmlFor="medicalNotes" optional><Textarea {...field("medicalNotes")} rows={3} defaultValue={a?.medical_notes ?? ""} placeholder="Treatments, medication, vet visits." /></Field>
      </FieldGroup>

      <FieldGroup title="Behavior" description="Helps match the animal with the right family.">
        <div className="grid gap-4 sm:grid-cols-3">
          {goodWith("goodWithKids", "Good with children", a?.good_with_kids)}
          {goodWith("goodWithDogs", "Good with dogs", a?.good_with_dogs)}
          {goodWith("goodWithCats", "Good with cats", a?.good_with_cats)}
        </div>
        <Field label="Temperament" htmlFor="temperament" optional><Textarea {...field("temperament")} rows={2} defaultValue={a?.temperament ?? ""} placeholder="e.g. Shy at first, loves walks, food-motivated." /></Field>
      </FieldGroup>

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
        <Button type="submit" loading={pending} disabled={uploading}>{a ? "Save changes" : "Add animal"}</Button>
      </div>
    </form>
  );
}
