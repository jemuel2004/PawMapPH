"use client";

import { useState, useTransition } from "react";
import { setShelterVerification } from "@/actions/directory";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Textarea } from "@/components/ui/form-controls";
import { toastResult } from "@/utils/toast";

export function ShelterVerifyButtons({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  return (
    <span className="inline-flex gap-2">
      <ConfirmDialog
        trigger={<Button size="xs" variant="secondary" disabled={pending}>Reject</Button>}
        title={`Reject ${name}?`}
        description="The shelter's managers see your reason and can update their details."
        confirmLabel="Reject"
        tone="danger"
        onConfirm={() => setShelterVerification(id, "rejected", reason)}
      >
        <Field label="Reason" htmlFor={`reason-${id}`}>
          <Textarea id={`reason-${id}`} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. We couldn't confirm the address. Please add a business permit photo." />
        </Field>
      </ConfirmDialog>
      <Button size="xs" loading={pending} onClick={() => start(async () => toastResult(await setShelterVerification(id, "verified", null)))}>Verify</Button>
    </span>
  );
}
