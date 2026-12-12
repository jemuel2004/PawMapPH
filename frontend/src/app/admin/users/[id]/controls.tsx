"use client";

import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { changeUserRole, resetUserPassword, setSensitiveAccess, setUserStatus, updateUserDetails } from "@/actions/users";
import { useActionForm } from "@/hooks/use-action-form";
import { TempPassword } from "@/components/shared/temp-password";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { Switch } from "@/components/ui/switch";
import { findRole, RoleOptions } from "@/components/forms/role-options";
import type { UserStatus } from "@pawmap/shared/constants";
import type { RoleOption } from "@pawmap/shared/permissions";
import { toastResult } from "@/utils/toast";

export function DetailsForm({ id, fullName, email, phone, isSelf }: { id: string; fullName: string; email: string; phone: string | null; isSelf: boolean }) {
  const { onSubmit, pending, errors, field } = useActionForm(updateUserDetails);
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="fullName" error={errors.fullName}><Input {...field("fullName")} defaultValue={fullName} /></Field>
        <Field
          label="Email"
          htmlFor="email"
          error={errors.email}
          hint={isSelf && <>Change your own email on <Link href="/admin/settings/profile" className="text-primary underline">your profile</Link>, where your password confirms it.</>}
        >
          <Input {...field("email")} type="email" defaultValue={email} readOnly={isSelf} />
        </Field>
        <Field label="Mobile number" htmlFor="phone" optional error={errors.phone}><Input {...field("phone")} defaultValue={phone ?? ""} /></Field>
      </div>
      <div className="flex justify-end"><Button type="submit" loading={pending}>Save details</Button></div>
    </form>
  );
}

/** `role` is written as `roleValue` does, e.g. "client" or "staff:4". */
export function RoleControl({ id, role, roles, shelterId, shelters }: { id: string; role: string; roles: RoleOption[]; shelterId: string | null; shelters: { id: string; name: string }[] }) {
  const [next, setNext] = useState(role);
  const [shelter, setShelter] = useState(shelterId ?? "");
  const [pending, start] = useTransition();
  const chosen = findRole(roles, next);
  const managesShelter = chosen?.baseRole === "shelter_manager";
  const changed = next !== role || (managesShelter && shelter !== (shelterId ?? ""));
  return (
    <div className="space-y-3">
      <Select id="role-select" aria-label="Role" aria-describedby="role-hint" value={next} onChange={(e) => setNext(e.target.value)}>
        <RoleOptions roles={roles} />
      </Select>
      {chosen?.description && <p id="role-hint" className="text-xs text-muted-foreground">{chosen.description}</p>}
      {managesShelter && (
        <Field label="Shelter" htmlFor="shelter-select">
          <Select id="shelter-select" value={shelter} onChange={(e) => setShelter(e.target.value)}>
            <option value="">Choose a shelter</option>
            {shelters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      )}
      <Button size="sm" disabled={!changed} loading={pending} onClick={() => start(async () => toastResult(await changeUserRole(id, next, shelter || null)))}>
        Save role
      </Button>
    </div>
  );
}

export function StatusControl({ id, name, status }: { id: string; name: string; status: UserStatus }) {
  const [reason, setReason] = useState("");
  if (status !== "active") {
    return (
      <ConfirmDialog trigger={<Button size="sm">Reactivate account</Button>} title={`Reactivate ${name}?`} description="They can sign in again." confirmLabel="Reactivate" onConfirm={() => setUserStatus(id, "active", "")} />
    );
  }
  const reasonField = (
    <Field label="Reason (kept in the audit log)" htmlFor={`reason-${id}`}>
      <Textarea id={`reason-${id}`} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Field>
  );
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmDialog trigger={<Button size="sm" variant="secondary">Suspend</Button>} title={`Suspend ${name}?`} description="They're signed out everywhere and can't sign in until reactivated." confirmLabel="Suspend" tone="danger" onConfirm={() => setUserStatus(id, "suspended", reason)}>
        {reasonField}
      </ConfirmDialog>
      <ConfirmDialog trigger={<Button size="sm" variant="danger-ghost">Deactivate</Button>} title={`Deactivate ${name}?`} description="Use for accounts that are no longer needed. Their reports and records are kept." confirmLabel="Deactivate" tone="danger" onConfirm={() => setUserStatus(id, "deactivated", reason)}>
        {reasonField}
      </ConfirmDialog>
    </div>
  );
}

export function PasswordReset({ id, name }: { id: string; name: string }) {
  const [password, setPassword] = useState<string | null>(null);
  if (password) return <TempPassword password={password} />;
  return (
    <ConfirmDialog
      trigger={<Button size="sm" variant="secondary"><KeyRound /> Issue temporary password</Button>}
      title={`Reset ${name}'s password?`}
      description="Their current password stops working and they're signed out everywhere. Confirm their identity before sharing the new one."
      confirmLabel="Reset password"
      onConfirm={async () => {
        const r = await resetUserPassword(id);
        if (r.ok && r.data) setPassword(r.data.password);
        return r;
      }}
    />
  );
}

export function SensitiveToggle({ id, allowed }: { id: string; allowed: boolean }) {
  const [value, setValue] = useState(allowed);
  const [pending, start] = useTransition();
  return (
    <label className="flex items-start justify-between gap-4">
      <span className="text-sm">
        Exact locations of sensitive species
        <span className="block text-xs text-muted-foreground">For researchers and DENR partners. Every grant is logged.</span>
      </span>
      <Switch
        checked={value}
        disabled={pending}
        onCheckedChange={(v) => {
          setValue(v);
          start(async () => {
            const r = await setSensitiveAccess(id, v);
            toastResult(r);
            if (!r.ok) setValue(!v);
          });
        }}
        aria-label="Allow exact locations of sensitive species"
      />
    </label>
  );
}
