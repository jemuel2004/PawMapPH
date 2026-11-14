"use client";

import { Ban } from "lucide-react";
import { useState } from "react";
import { cancelRescueReport } from "@/actions/rescues";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Textarea } from "@/components/ui/form-controls";

export function CancelReport({ reportId, reference }: { reportId: number; reference: string }) {
  const [reason, setReason] = useState("");
  return (
    <ConfirmDialog
      trigger={<Button variant="danger-ghost" size="sm"><Ban /> Cancel report</Button>}
      title={`Cancel report ${reference}?`}
      description="Rescuers will stop working on it. You can submit a new report if the animal needs help again."
      confirmLabel="Cancel report"
      tone="danger"
      onConfirm={() => cancelRescueReport(reportId, reason)}
    >
      <Field label="Reason" optional htmlFor="cancel-reason">
        <Textarea id="cancel-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The owner came and took the dog home." />
      </Field>
    </ConfirmDialog>
  );
}
