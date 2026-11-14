"use client";

import { UserMinus, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { linkShelterManager, setShelterVerification, unlinkShelterManager } from "@/actions/directory";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import type { VerificationStatus } from "@pawmap/shared/constants";
import { toastResult } from "@/utils/toast";

export function VerificationControls({ id, name, status }: { id: string; name: string; status: VerificationStatus }) {
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  const reasonField = (
    <Field label="Reason (sent to the shelter's managers)" htmlFor={`v-${id}`}>
      <Textarea id={`v-${id}`} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Field>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "verified" && (
        <Button size="sm" loading={pending} onClick={() => start(async () => toastResult(await setShelterVerification(id, "verified", null)))}>Verify</Button>
      )}
      {status === "verified" && (
        <ConfirmDialog trigger={<Button size="sm" variant="secondary">Suspend</Button>} title={`Suspend ${name}?`} description="Its listings disappear from the public site until it is verified again." confirmLabel="Suspend" tone="danger" onConfirm={() => setShelterVerification(id, "suspended", reason)}>
          {reasonField}
        </ConfirmDialog>
      )}
      {status === "pending" && (
        <ConfirmDialog trigger={<Button size="sm" variant="secondary">Reject</Button>} title={`Reject ${name}?`} confirmLabel="Reject" tone="danger" onConfirm={() => setShelterVerification(id, "rejected", reason)}>
          {reasonField}
        </ConfirmDialog>
      )}
    </div>
  );
}

export function LinkManager({ shelterId }: { shelterId: string }) {
  const [email, setEmail] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!email.trim()) return;
        start(async () => {
          const r = await linkShelterManager(shelterId, email);
          toastResult(r);
          if (r.ok) setEmail("");
        });
      }}
      className="flex gap-2"
    >
      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Account email" aria-label="Manager email" />
      <Button type="submit" variant="secondary" loading={pending} className="shrink-0">{!pending && <UserPlus />} Add</Button>
    </form>
  );
}

export function UnlinkManager({ userId, name }: { userId: string; name: string }) {
  return (
    <ConfirmDialog
      trigger={<Button variant="ghost" size="icon-sm" aria-label={`Remove ${name}`}><UserMinus /></Button>}
      title={`Remove ${name} as a manager?`}
      description="Their account stays active but loses access to this shelter's tools."
      confirmLabel="Remove"
      tone="danger"
      onConfirm={() => unlinkShelterManager(userId)}
    />
  );
}
