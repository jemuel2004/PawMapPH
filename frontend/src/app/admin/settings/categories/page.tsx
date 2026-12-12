import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { TextLink } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { formatNumber } from "@pawmap/shared/format";
import { CategoryDialog, DeleteCategory, type CategoryValues } from "./category-dialog";
import { api } from "@/services/api-client";

type Categories = {
  categories: (CategoryValues & { slug: string; species: number; records: number })[];
  unassigned: { class_name: string | null; species: number }[];
};

export const metadata: Metadata = { title: "Animal categories" };

export default async function CategoriesPage() {
  const user = await requirePermission("settings.view");
  const canEdit = can(user, "settings.manage");
  const { categories, unassigned } = await api<Categories>("/api/admin/categories");
  const nextOrder = (categories.at(-1)?.sort_order ?? 0) + 10;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Categories group species on the map, in the directory and in reports. Imported species join a category through its taxon groups
          (taxonomic classes such as Aves or Reptilia).
        </p>
        {canEdit && <CategoryDialog nextOrder={nextOrder} />}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <Table>
          <THead>
            <tr>
              <TH>Category</TH>
              <TH>Type</TH>
              <TH>Taxon groups</TH>
              <TH className="text-right">Species</TH>
              <TH className="text-right">Records</TH>
              {canEdit && <TH className="w-24"><span className="sr-only">Actions</span></TH>}
            </tr>
          </THead>
          <tbody>
            {categories.map((c) => (
              <TR key={c.id}>
                <TD>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{c.name}</span>
                    {!c.is_active && <Badge tone="outline">Off</Badge>}
                  </div>
                  {c.description && <p className="max-w-md text-xs text-muted-foreground">{c.description}</p>}
                </TD>
                <TD className="capitalize text-muted-foreground">{c.kind}</TD>
                <TD label="Groups" className="text-muted-foreground">{c.taxon_groups.length ? c.taxon_groups.join(", ") : "—"}</TD>
                <TD label="Species" className="tabular text-right">
                  <TextLink href={c.species > 0 && can(user, "species.view") && `/admin/species?category=${c.id}`} className="text-foreground">{formatNumber(c.species)}</TextLink>
                </TD>
                <TD label="Records" className="tabular text-right">{formatNumber(c.records)}</TD>
                {canEdit && (
                  <TD>
                    <div className="flex justify-end gap-1">
                      <CategoryDialog category={c} />
                      <DeleteCategory id={c.id} name={c.name} inUse={c.species + c.records > 0} />
                    </div>
                  </TD>
                )}
              </TR>
            ))}
          </tbody>
        </Table>
      </div>

      {unassigned.length > 0 && (
        <div className="rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning-foreground">
          <p className="font-medium">Species without a category</p>
          <p className="mt-0.5">
            {unassigned.map((u) => `${u.class_name ?? "Unknown class"} (${u.species})`).join(", ")}. Add the class to a category&apos;s taxon groups to file them.
          </p>
        </div>
      )}
    </div>
  );
}
