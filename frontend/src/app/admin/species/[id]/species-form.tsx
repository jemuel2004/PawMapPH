"use client";

import { RefreshCw } from "lucide-react";
import { useTransition } from "react";
import { refreshSpeciesInfo, updateSpecies } from "@/actions/species";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FieldGroup, Input, Select, Textarea } from "@/components/ui/form-controls";
import { IUCN_LABELS } from "@pawmap/shared/constants";
import { toastResult } from "@/utils/toast";

export type SpeciesValues = {
  id: number; common_name: string | null; local_names: string | null; category_id: number | null; iucn_status: string | null;
  is_endemic: boolean | null; is_sensitive: boolean; description: string | null; habitat: string | null;
  description_source: string | null; image_url: string | null; image_credit: string | null; image_license: string | null;
};

export function SpeciesForm({ s, categories }: { s: SpeciesValues; categories: { id: number; name: string }[] }) {
  const { onSubmit, pending, errors, field } = useActionForm(updateSpecies);
  return (
    <form onSubmit={onSubmit} className="space-y-8" noValidate>
      <input type="hidden" name="id" value={s.id} />
      <FieldGroup title="Names">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Common name" htmlFor="commonName" optional>
            <Input {...field("commonName")} defaultValue={s.common_name ?? ""} />
          </Field>
          <Field label="Local names" htmlFor="localNames" optional hint="Filipino or regional names, separated by commas.">
            <Input {...field("localNames")} defaultValue={s.local_names ?? ""} placeholder="e.g. Haribon, Agila" />
          </Field>
        </div>
      </FieldGroup>
      <FieldGroup title="Classification and status" description="Sensitive species have their exact locations hidden on public maps and exports.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Category" htmlFor="categoryId">
            <Select {...field("categoryId")} defaultValue={s.category_id ? String(s.category_id) : ""}>
              <option value="">Uncategorized</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="IUCN Red List status" htmlFor="iucnStatus">
            <Select {...field("iucnStatus")} defaultValue={s.iucn_status ?? ""}>
              <option value="">Not set</option>
              {Object.entries(IUCN_LABELS).map(([v, l]) => <option key={v} value={v}>{v} · {l}</option>)}
            </Select>
          </Field>
          <Field label="Endemic to the Philippines" htmlFor="endemic">
            <Select {...field("endemic")} defaultValue={s.is_endemic === null ? "" : s.is_endemic ? "yes" : "no"}>
              <option value="">Unknown</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          </Field>
        </div>
        <Checkbox name="sensitive" defaultChecked={s.is_sensitive} label="Hide exact locations (sensitive species)" description="Applies to every record of this species. Recommended for species targeted by poaching or the pet trade." />
      </FieldGroup>
      <FieldGroup title="Description">
        <Field label="Description" htmlFor="description" optional>
          <Textarea {...field("description")} rows={5} defaultValue={s.description ?? ""} />
        </Field>
        <Field label="Source URL" htmlFor="descriptionSource" optional error={errors.descriptionSource} hint="Cite where the description comes from.">
          <Input {...field("descriptionSource")} defaultValue={s.description_source ?? ""} />
        </Field>
        <Field label="Habitat" htmlFor="habitat" optional>
          <Input {...field("habitat")} defaultValue={s.habitat ?? ""} placeholder="e.g. Lowland forest, mangroves" />
        </Field>
      </FieldGroup>
      <FieldGroup title="Photo">
        <Field label="Image URL" htmlFor="imageUrl" optional error={errors.imageUrl}>
          <Input {...field("imageUrl")} defaultValue={s.image_url ?? ""} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Credit" htmlFor="imageCredit" optional>
            <Input {...field("imageCredit")} defaultValue={s.image_credit ?? ""} />
          </Field>
          <Field label="License" htmlFor="imageLicense" optional>
            <Input {...field("imageLicense")} defaultValue={s.image_license ?? ""} placeholder="e.g. CC BY 4.0" />
          </Field>
        </div>
      </FieldGroup>
      <div className="flex justify-end border-t border-border pt-5">
        <Button type="submit" loading={pending}>Save species</Button>
      </div>
    </form>
  );
}

export function RefreshInfoButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="secondary" loading={pending} onClick={() => start(async () => toastResult(await refreshSpeciesInfo(id)))}>
      {!pending && <RefreshCw />} Fill gaps from GBIF and Wikipedia
    </Button>
  );
}
