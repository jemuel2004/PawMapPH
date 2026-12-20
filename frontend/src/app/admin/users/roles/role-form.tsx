"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Trash } from "lucide-react";
import { deleteRole, saveRole } from "@/actions/roles";
import { FormBar } from "@/components/forms/form-bar";
import { useActionForm } from "@/hooks/use-action-form";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import { PERMISSION_ACTIONS, permissionModules, type AccessRole, type Permission, type PermissionAction } from "@pawmap/shared/permissions";

type BaseRole = AccessRole["baseRole"];
type Module = (typeof permissionModules)[number];

const KINDS: Record<BaseRole, { label: string; hint: string; area: string }> = {
  staff: { label: "Staff", hint: "Works in the administration area, only on what you choose below.", area: "Administration area" },
  client: { label: "Client", hint: "Uses the public site and an account page.", area: "" },
  rescuer: { label: "Rescuer", hint: "Has the rescuer dashboard and can be assigned cases.", area: "Rescuer dashboard" },
  shelter_manager: { label: "Shelter manager", hint: "Has the shelter dashboard, for one shelter.", area: "Shelter dashboard" },
};

const actionsOf = (m: Module) => Object.keys(PERMISSION_ACTIONS).filter((a) => a in m.actions) as PermissionAction[];
const keyOf = (m: Module, action: PermissionAction) => `${m.key}.${action}` as Permission;

/**
 * Adds a role, or changes `role`. `start` is what the form begins with; `standard` holds the usual
 * permissions of each kind of account, for when the kind is changed while making a new role.
 */
export function RoleForm({ role, start, standard }: {
  role?: AccessRole;
  start: Pick<AccessRole, "baseRole" | "description" | "permissions">;
  standard?: Record<BaseRole, Permission[]>;
}) {
  const [baseRole, setBaseRole] = useState(start.baseRole);
  const [held, setHeld] = useState<ReadonlySet<Permission>>(new Set(start.permissions));
  const { onSubmit, pending, errors, setErrors, field } = useActionForm(saveRole);

  const modules = permissionModules.filter((m) => m.roles.includes(baseRole));
  const groups = [
    { title: KINDS[baseRole].area, modules: modules.filter((m) => !m.roles.includes("client")) },
    { title: "Public site", modules: modules.filter((m) => m.roles.includes("client")) },
  ].filter((g) => g.modules.length > 0);

  const change = (update: (next: Set<Permission>) => void) => {
    const next = new Set(held);
    update(next);
    setHeld(next);
    if (errors.permissions) setErrors(({ permissions: _removed, ...rest }) => rest);
  };
  // Changing something includes seeing it, so the two go together here as they do in the API.
  const toggle = (m: Module, action: PermissionAction, on: boolean) =>
    change((next) => {
      if (on) {
        next.add(keyOf(m, action));
        if ("view" in m.actions) next.add(keyOf(m, "view"));
      } else if (action === "view") actionsOf(m).forEach((a) => next.delete(keyOf(m, a)));
      else next.delete(keyOf(m, action));
    });

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {role && <input type="hidden" name="id" value={role.id} />}
      {role && <input type="hidden" name="version" value={role.updatedAt.toISOString()} />}
      <Panel>
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="name" required error={errors.name}>
            <Input {...field("name")} defaultValue={role?.name} maxLength={60} placeholder="e.g. Volunteer coordinator" />
          </Field>
          {role ? (
            <input type="hidden" name="baseRole" value={baseRole} />
          ) : (
            <Field label="Kind of account" htmlFor="baseRole" hint={KINDS[baseRole].hint} error={errors.baseRole}>
              <Select
                {...field("baseRole")}
                value={baseRole}
                onChange={(e) => {
                  const kind = e.target.value as BaseRole;
                  setBaseRole(kind);
                  setHeld(new Set(standard?.[kind]));
                }}
              >
                {Object.entries(KINDS).map(([value, k]) => <option key={value} value={value}>{k.label}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Description" htmlFor="description" optional error={errors.description} hint="Shown when choosing a role for someone." className="sm:col-span-2">
            <Textarea {...field("description")} rows={2} defaultValue={start.description} maxLength={300} />
          </Field>
        </div>
      </Panel>

      {errors.permissions && <p className="text-sm font-medium text-danger-foreground" role="alert">{errors.permissions}</p>}
      {groups.map((g) => (
        <Panel key={g.title} title={g.title} bodyClassName="divide-y divide-border">
          {g.modules.map((m) => {
            const all = actionsOf(m).every((a) => held.has(keyOf(m, a)));
            return (
              <div key={m.key} role="group" aria-labelledby={`area-${m.key}`} className="grid gap-x-8 gap-y-3 px-4 py-4 sm:px-5 lg:grid-cols-[12rem_1fr]">
                <div className="flex items-baseline justify-between gap-3 lg:block">
                  <h3 id={`area-${m.key}`} className="text-sm font-semibold">{m.label}</h3>
                  {actionsOf(m).length > 1 && (
                    <button
                      type="button"
                      className="tap rounded text-xs text-primary hover:underline lg:mt-1"
                      aria-label={`${all ? "Clear all" : "Choose all"}: ${m.label}`}
                      onClick={() => change((next) => actionsOf(m).forEach((a) => (all ? next.delete(keyOf(m, a)) : next.add(keyOf(m, a)))))}
                    >
                      {all ? "Clear all" : "Choose all"}
                    </button>
                  )}
                </div>
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
                  {actionsOf(m).map((a) => (
                    <Checkbox
                      key={a}
                      name="permissions[]"
                      value={keyOf(m, a)}
                      checked={held.has(keyOf(m, a))}
                      onChange={(e) => toggle(m, a, e.target.checked)}
                      label={PERMISSION_ACTIONS[a]}
                      description={m.actions[a]}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </Panel>
      ))}

      <FormBar>
        <Link href="/admin/users/roles" className={buttonClass("secondary", "md")}>Cancel</Link>
        <Button type="submit" loading={pending}>{role ? "Save role" : "Add role"}</Button>
      </FormBar>
    </form>
  );
}

export function DeleteRoleButton({ id, name }: { id: number; name: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={<Button variant="danger-ghost" size="sm"><Trash /> Delete role</Button>}
      title={`Delete the role "${name}"?`}
      description="No one has this role, so nobody loses access."
      confirmLabel="Delete role"
      tone="danger"
      onConfirm={async () => {
        const r = await deleteRole(id);
        if (r.ok && r.redirect) router.push(r.redirect);
        return r;
      }}
    />
  );
}
