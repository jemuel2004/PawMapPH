"use client";

import { HeartCrack, HandHeart } from "lucide-react";
import { useState } from "react";
import { createLostFoundReport } from "@/actions/lostfound";
import { ChoiceCards } from "@/components/forms/choice-cards";
import { PhotoUploader } from "@/components/forms/photo-uploader";
import { useActionForm } from "@/hooks/use-action-form";
import { LazyLocationPicker } from "@/components/map/lazy";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FieldGroup, Input, Select, Textarea } from "@/components/ui/form-controls";
import { LF_AGE_LABELS, LF_LOCATION_LABELS, PET_TYPES, SEX_LABELS, SIZE_LABELS } from "@pawmap/shared/constants";
import { todayInManila } from "@pawmap/shared/format";

export function LostFoundForm({ defaultKind, defaultPhone }: { defaultKind: "lost" | "found" | ""; defaultPhone: string }) {
  const [kind, setKind] = useState<"lost" | "found" | "">(defaultKind);
  const [uploading, setUploading] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(createLostFoundReport);
  const lost = kind === "lost";

  return (
    <form onSubmit={onSubmit} className="space-y-8" noValidate>
      <FieldGroup title="Lost or found?" description="Choose one to tailor the form.">
        <ChoiceCards
          name="kind"
          ariaLabel="Lost or found"
          columns={2}
          value={kind}
          onChange={setKind}
          error={errors.kind}
          options={[
            { value: "lost", label: "I lost my pet", description: "Your pet is missing", icon: HeartCrack },
            { value: "found", label: "I found a pet", description: "You found or are keeping an animal", icon: HandHeart },
          ]}
        />
      </FieldGroup>

      <FieldGroup title="About the pet" description="The more specific, the better the matches.">
        {lost && (
          <Field label="Pet's name" htmlFor="petName" required error={errors.petName}>
            <Input {...field("petName")} maxLength={80} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Animal" htmlFor="animalType" required error={errors.animalType}>
            <Select {...field("animalType")} defaultValue="">
              <option value="" disabled>Choose one</option>
              {Object.entries(PET_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Breed" htmlFor="breed" optional error={errors.breed}>
            <Input {...field("breed")} placeholder="e.g. Aspin, Shih Tzu, Puspin" />
          </Field>
          <Field label="Color and coat" htmlFor="color" required error={errors.color}>
            <Input {...field("color")} placeholder="e.g. brown with white chest" />
          </Field>
          <Field label="Sex" htmlFor="sex" required error={errors.sex}>
            <Select {...field("sex")} defaultValue="unknown">
              {Object.entries(SEX_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Size" htmlFor="size" optional>
            <Select {...field("size")} defaultValue="">
              <option value="">Not sure</option>
              {Object.entries(SIZE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Age" htmlFor="ageGroup" optional>
            <Select {...field("ageGroup")} defaultValue="">
              <option value="">Not sure</option>
              {Object.entries(LF_AGE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Distinguishing marks" htmlFor="marks" optional error={errors.marks} hint="Scars, collar color, tag, ear notch, anything unique.">
          <Input {...field("marks")} maxLength={300} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Wearing a collar?" htmlFor="hasCollar" optional>
            <Select {...field("hasCollar")} defaultValue="">
              <option value="">Not sure</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          </Field>
          <Field label="Microchipped?" htmlFor="microchipped" optional>
            <Select {...field("microchipped")} defaultValue="">
              <option value="">Not sure</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          </Field>
        </div>
        <Field label="Photos" optional hint="A clear photo is the single most useful thing for a match.">
          <PhotoUploader entity="lost_found" max={4} onBusyChange={setUploading} cover />
        </Field>
      </FieldGroup>

      <FieldGroup title={lost ? "When and where was it last seen?" : kind ? "When and where did you find it?" : "When and where?"} description="The public map shows only an approximate area.">
        <Field label="Date" htmlFor="eventDate" required error={errors.eventDate} className="sm:max-w-xs">
          <Input {...field("eventDate")} type="date" max={todayInManila()} defaultValue={todayInManila()} />
        </Field>
        <LazyLocationPicker askBarangay error={errors.latitude} />
        <Field label="Nearby landmark" htmlFor="landmark" optional>
          <Input {...field("landmark")} placeholder="e.g. near the chapel on Rizal St." />
        </Field>
        {kind === "found" && (
          <Field label="Where is the animal now?" htmlFor="currentLocation">
            <Select {...field("currentLocation")} defaultValue="with_finder">
              {Object.entries(LF_LOCATION_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Anything else?" htmlFor="description" optional error={errors.description}>
          <Textarea {...field("description")} rows={3} maxLength={1500} placeholder={lost ? "e.g. Scared of motorcycles, answers to her name." : "e.g. Very friendly, seems well cared for."} />
        </Field>
      </FieldGroup>

      <FieldGroup title="Contact" description="People who respond can reach you here.">
        <Field label="Mobile number" htmlFor="contactPhone" required error={errors.contactPhone} className="sm:max-w-xs">
          <Input {...field("contactPhone")} type="tel" inputMode="tel" defaultValue={defaultPhone} />
        </Field>
        <Checkbox name="showPhone" label="Show my number to signed-in users" description="If unchecked, people send you a message through PawMap instead." />
      </FieldGroup>

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-end">
        {uploading && <p className="text-sm text-muted-foreground sm:mr-auto">Waiting for photos to finish uploading…</p>}
        <Button type="submit" size="lg" loading={pending} disabled={uploading}>
          {pending ? "Posting…" : "Post"}
        </Button>
      </div>
    </form>
  );
}
