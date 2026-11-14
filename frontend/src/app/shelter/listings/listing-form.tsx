"use client";

import { saveListing } from "@/actions/shelter";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";

export type ListingValues = { id: number; animal_id: number; headline: string; story: string; adoption_fee: string; requirements: string | null; status: string };

export function ListingForm({ listing: l, animals, animalId }: {
  listing?: ListingValues;
  animals: { id: number; name: string; label: string }[];
  animalId?: number;
}) {
  const { onSubmit, pending, errors, field } = useActionForm(saveListing);
  // Two submit buttons share one form; the clicked one decides whether to publish.
  return (
    <form
      onSubmit={(e) => {
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const input = e.currentTarget.elements.namedItem("publish") as HTMLInputElement;
        input.value = submitter?.value === "publish" ? "on" : "";
        onSubmit(e);
      }}
      className="space-y-5"
      noValidate
    >
      {l && <input type="hidden" name="id" value={l.id} />}
      <input type="hidden" name="publish" defaultValue="" />
      {l ? (
        <input type="hidden" name="animalId" value={l.animal_id} />
      ) : (
        <Field label="Animal" htmlFor="animalId" required error={errors.animalId} hint={animals.length ? "Animals in your care without an open listing." : undefined}>
          {animals.length ? (
            <Select {...field("animalId")} defaultValue={animalId ? String(animalId) : ""}>
              <option value="" disabled>Choose an animal</option>
              {animals.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.label}</option>)}
            </Select>
          ) : <p className="text-sm text-muted-foreground">Every animal in your care already has a listing. Record an intake first.</p>}
        </Field>
      )}
      <Field label="Headline" htmlFor="headline" required error={errors.headline} hint="One line that sums them up, e.g. “Gentle senior who loves naps in the sun”.">
        <Input {...field("headline")} defaultValue={l?.headline} maxLength={100} />
      </Field>
      <Field label="Their story" htmlFor="story" required error={errors.story} hint="Personality, history, routine and what kind of home suits them. At least a few sentences.">
        <Textarea {...field("story")} rows={7} defaultValue={l?.story} maxLength={3000} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Adoption fee (₱)" htmlFor="adoptionFee" optional error={errors.adoptionFee} hint="0 for no fee.">
          <Input {...field("adoptionFee")} type="number" min={0} step="1" defaultValue={l ? Number(l.adoption_fee) : 0} />
        </Field>
        <Field label="Requirements" htmlFor="requirements" optional hint="e.g. Home visit, fenced yard, spay agreement.">
          <Textarea {...field("requirements")} rows={2} defaultValue={l?.requirements ?? ""} maxLength={1000} />
        </Field>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        {(!l || l.status === "draft") && <Button type="submit" variant="secondary" value="draft" loading={pending}>Save as draft</Button>}
        <Button type="submit" value="publish" loading={pending}>{l?.status === "published" ? "Save changes" : l?.status === "paused" ? "Save and publish again" : "Publish listing"}</Button>
      </div>
    </form>
  );
}
