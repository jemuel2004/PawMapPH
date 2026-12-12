"use client";

import { useState } from "react";
import { createRecord, updateRecord } from "@/actions/records";
import { SpeciesSearch } from "@/components/forms/combobox";
import { useActionForm } from "@/hooks/use-action-form";
import { LazyLocationPicker } from "@/components/map/lazy";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, Input, Select, Textarea } from "@/components/ui/form-controls";
import { BASIS_OF_RECORD_LABELS } from "@pawmap/shared/constants";
import { todayInManila } from "@pawmap/shared/format";

export type RecordValues = {
  id?: string;
  speciesId: number | null;
  speciesLabel: string | null;
  scientificName: string;
  commonName: string | null;
  categoryId: number | null;
  observedOn: string | null;
  latitude: number | null;
  longitude: number | null;
  locality: string | null;
  individualCount: number | null;
  basisOfRecord: string | null;
  recordedBy: string | null;
  notes: string | null;
};

export function RecordForm({ values, categories }: { values?: RecordValues; categories: { id: number; name: string }[] }) {
  const editing = Boolean(values?.id);
  const [species, setSpecies] = useState<{ id: number; label: string } | null>(
    values?.speciesId ? { id: values.speciesId, label: values.speciesLabel ?? values.scientificName } : null,
  );
  const { onSubmit, pending, errors, field } = useActionForm(editing ? updateRecord : createRecord);

  return (
    <form onSubmit={onSubmit} className="space-y-8" noValidate>
      {values?.id && <input type="hidden" name="id" value={values.id} />}
      <FieldGroup title="Animal" description="Pick a species from the directory, or type a scientific name for a new one.">
        <Field label="Species" hint={species ? undefined : "Search by common or scientific name."}>
          <SpeciesSearch selected={species?.label} onSelect={(s) => setSpecies({ id: s.id, label: `${s.common_name ?? s.scientific_name} (${s.scientific_name})` })} onClear={() => setSpecies(null)} />
          <input type="hidden" name="speciesId" value={species?.id ?? ""} />
        </Field>
        {!species && (
          <Field label="Scientific name" htmlFor="scientificName" error={errors.scientificName}>
            <Input {...field("scientificName")} defaultValue={values?.scientificName ?? ""} placeholder="e.g. Pithecophaga jefferyi" />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Common name override" htmlFor="commonName" optional>
            <Input {...field("commonName")} defaultValue={values?.commonName ?? ""} />
          </Field>
          <Field label="Category" htmlFor="categoryId" optional hint="Defaults to the species' category.">
            <Select {...field("categoryId")} defaultValue={values?.categoryId ? String(values.categoryId) : ""}>
              <option value="">Use the species category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        </div>
      </FieldGroup>

      <FieldGroup title="Observation">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date observed" htmlFor="observedOn" optional error={errors.observedOn}>
            <Input {...field("observedOn")} type="date" max={todayInManila()} defaultValue={values?.observedOn ?? ""} />
          </Field>
          <Field label="Individuals" htmlFor="individualCount" optional error={errors.individualCount}>
            <Input {...field("individualCount")} type="number" min={0} defaultValue={values?.individualCount ?? ""} />
          </Field>
          <Field label="Record type" htmlFor="basisOfRecord">
            <Select {...field("basisOfRecord")} defaultValue={values?.basisOfRecord ?? "HUMAN_OBSERVATION"}>
              {Object.entries(BASIS_OF_RECORD_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Recorded by" htmlFor="recordedBy" optional>
          <Input {...field("recordedBy")} defaultValue={values?.recordedBy ?? ""} />
        </Field>
      </FieldGroup>

      <FieldGroup title="Location" description="Moving the pin recalculates the region, province, city and barangay.">
        <LazyLocationPicker
          defaultValue={values?.latitude !== null && values?.latitude !== undefined && values.longitude !== null ? { lat: values.latitude, lng: values.longitude } : null}
          error={errors.latitude}
        />
        <Field label="Locality description" htmlFor="locality" optional>
          <Input {...field("locality")} defaultValue={values?.locality ?? ""} placeholder="e.g. Mt. Apo Natural Park, near the trail head" />
        </Field>
      </FieldGroup>

      <FieldGroup title="Notes">
        <Textarea {...field("notes")} aria-label="Notes" rows={3} defaultValue={values?.notes ?? ""} />
      </FieldGroup>

      <div className="flex justify-end border-t border-border pt-5">
        <Button type="submit" loading={pending}>{editing ? "Save changes" : "Add record"}</Button>
      </div>
    </form>
  );
}
