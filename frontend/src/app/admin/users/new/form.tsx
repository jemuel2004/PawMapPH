"use client";

import Link from "next/link";
import { useState } from "react";
import { createUser } from "@/actions/users";
import { useActionForm } from "@/hooks/use-action-form";
import { TempPassword } from "@/components/shared/temp-password";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { findRole, RoleOptions } from "@/components/forms/role-options";
import type { RoleOption } from "@pawmap/shared/permissions";

export function NewUserForm({ shelters, roles }: { shelters: { id: string; name: string }[]; roles: RoleOption[] }) {
  const [role, setRole] = useState("rescuer");
  const chosen = findRole(roles, role);
  const [created, setCreated] = useState<{ password: string; id: string } | null>(null);
  const { onSubmit, pending, errors, field } = useActionForm(createUser, {
    resetOnSuccess: true,
    onSuccess: (r) => r.data && setCreated(r.data),
  });

  if (created) {
    return (
      <div className="space-y-4">
        <TempPassword password={created.password} />
        <div className="flex gap-2">
          <Link href={`/admin/users/${created.id}`} className={buttonClass("primary", "md")}>Open the account</Link>
          <Button variant="secondary" onClick={() => setCreated(null)}>Create another</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="fullName" required error={errors.fullName}><Input {...field("fullName")} /></Field>
        <Field label="Email" htmlFor="email" required error={errors.email}><Input {...field("email")} type="email" /></Field>
        <Field label="Mobile number" htmlFor="phone" optional error={errors.phone}><Input {...field("phone")} type="tel" /></Field>
        <Field label="Role" htmlFor="role" required hint={chosen?.description} error={errors.role}>
          <Select {...field("role")} value={role} onChange={(e) => setRole(e.target.value)}>
            <RoleOptions roles={roles} />
          </Select>
        </Field>
        {chosen?.baseRole === "shelter_manager" && (
          <Field label="Shelter" htmlFor="shelterId" required error={errors.shelterId}>
            <Select {...field("shelterId")} defaultValue="">
              <option value="" disabled>Choose a shelter</option>
              {shelters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        )}
        {chosen?.baseRole === "rescuer" && (
          <Field label="Organization" htmlFor="organization" optional><Input {...field("organization")} placeholder="e.g. Metro Paws Rescue Volunteers" /></Field>
        )}
      </div>
      <p className="text-sm text-muted-foreground">A temporary password is generated. The person is asked to change it after signing in.</p>
      <div className="flex justify-end border-t border-border pt-4">
        <Button type="submit" loading={pending}>Create account</Button>
      </div>
    </form>
  );
}
