"use client";

import { Pencil, Plus, Trash } from "lucide-react";
import { useState } from "react";
import { deleteCategory, saveCategory } from "@/actions/settings";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { Tooltip } from "@/components/ui/menu";

export type CategoryValues = { id: number; name: string; description: string | null; kind: string; taxon_groups: string[]; sort_order: number; is_active: boolean };

export function CategoryDialog({ category: c, nextOrder = 0 }: { category?: CategoryValues; nextOrder?: number }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(saveCategory, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        {c ? <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`}><Pencil /></Button> : <Button><Plus /> New category</Button>}
      </DialogTrigger>
      <DialogContent title={c ? `Edit ${c.name}` : "New category"}>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {c && <input type="hidden" name="id" value={c.id} />}
          <Field label="Name" htmlFor="name" error={errors.name}><Input {...field("name")} defaultValue={c?.name} maxLength={60} /></Field>
          <Field label="Description" htmlFor="description" optional error={errors.description}><Textarea {...field("description")} rows={2} defaultValue={c?.description ?? ""} maxLength={300} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" htmlFor="kind">
              <Select {...field("kind")} defaultValue={c?.kind ?? "wildlife"}>
                <option value="wildlife">Wildlife</option>
                <option value="domestic">Domestic</option>
              </Select>
            </Field>
            <Field label="Display order" htmlFor="sortOrder" hint="Lower numbers come first." error={errors.sortOrder}>
              <Input {...field("sortOrder")} type="number" min={0} max={999} defaultValue={c?.sort_order ?? nextOrder} />
            </Field>
          </div>
          <Field label="Taxon groups" htmlFor="taxonGroups" optional hint="Classes separated by commas, for example Aves or Amphibia." error={errors.taxonGroups}>
            <Input {...field("taxonGroups")} defaultValue={c?.taxon_groups.join(", ")} />
          </Field>
          <Checkbox name="isActive" defaultChecked={c?.is_active ?? true} label="Show in filters and forms" />
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteCategory({ id, name, inUse }: { id: number; name: string; inUse: boolean }) {
  if (inUse) {
    return (
      <Tooltip content="In use. Turn it off instead.">
        <span tabIndex={0} role="img" className="inline-flex size-8 items-center justify-center rounded-md text-subtle-foreground/60" aria-label={`${name} is in use and can't be deleted`}>
          <Trash className="size-4" />
        </span>
      </Tooltip>
    );
  }
  return (
    <ConfirmDialog
      trigger={<Button variant="ghost" size="icon-sm" aria-label={`Delete ${name}`}><Trash /></Button>}
      title={`Delete "${name}"?`}
      description="No species or records use it."
      confirmLabel="Delete"
      tone="danger"
      onConfirm={() => deleteCategory(id)}
    />
  );
}
