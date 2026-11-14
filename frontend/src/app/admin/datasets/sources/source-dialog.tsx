"use client";

import { Pencil, Plus, Trash } from "lucide-react";
import { useState } from "react";
import { deleteSource, saveSource } from "@/actions/datasets";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { SOURCE_TYPE_LABELS } from "@pawmap/shared/constants";

export type SourceValues = {
  id: number; name: string; source_type: string; publisher: string | null; description: string | null; url: string | null;
  license: string | null; license_url: string | null; citation: string | null; record_url_template: string | null; is_active: boolean;
};

export function SourceDialog({ source }: { source?: SourceValues }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(saveSource, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        {source ? <Button variant="ghost" size="icon-sm" aria-label={`Edit ${source.name}`}><Pencil /></Button> : <Button><Plus /> Add source</Button>}
      </DialogTrigger>
      <DialogContent title={source ? `Edit ${source.name}` : "Add a data source"} description="Describe where records come from and under which license they can be used." size="lg">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {source && <input type="hidden" name="id" value={source.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="name" required error={errors.name}>
              <Input {...field("name")} defaultValue={source?.name} />
            </Field>
            <Field label="Type" htmlFor="sourceType" required>
              <Select {...field("sourceType")} defaultValue={source?.source_type ?? "partner"}>
                {Object.entries(SOURCE_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Publisher" htmlFor="publisher" optional>
              <Input {...field("publisher")} defaultValue={source?.publisher ?? ""} />
            </Field>
            <Field label="Website" htmlFor="url" optional error={errors.url}>
              <Input {...field("url")} defaultValue={source?.url ?? ""} />
            </Field>
            <Field label="License" htmlFor="license" optional>
              <Input {...field("license")} defaultValue={source?.license ?? ""} placeholder="e.g. CC BY 4.0" />
            </Field>
            <Field label="License URL" htmlFor="licenseUrl" optional error={errors.licenseUrl}>
              <Input {...field("licenseUrl")} defaultValue={source?.license_url ?? ""} />
            </Field>
          </div>
          <Field label="Record link template" htmlFor="recordUrlTemplate" optional error={errors.recordUrlTemplate} hint="Used to link each record back to its source, e.g. https://www.gbif.org/occurrence/{id}">
            <Input {...field("recordUrlTemplate")} defaultValue={source?.record_url_template ?? ""} />
          </Field>
          <Field label="Description" htmlFor="description" optional>
            <Textarea {...field("description")} rows={3} defaultValue={source?.description ?? ""} />
          </Field>
          <Field label="How to cite" htmlFor="citation" optional>
            <Textarea {...field("citation")} rows={2} defaultValue={source?.citation ?? ""} />
          </Field>
          <Checkbox name="isActive" defaultChecked={source?.is_active ?? true} label="Active" description="Inactive sources can't receive new imports but keep their records." />
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteSourceButton({ id, name }: { id: number; name: string }) {
  return (
    <ConfirmDialog
      trigger={<Button variant="ghost" size="icon-sm" aria-label={`Delete ${name}`}><Trash /></Button>}
      title={`Delete ${name}?`}
      description="Only sources without any records or imports can be deleted."
      confirmLabel="Delete"
      tone="danger"
      onConfirm={() => deleteSource(id)}
    />
  );
}
