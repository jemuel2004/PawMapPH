"use client";

import { useState } from "react";
import { adminSetListingStatus } from "@/actions/adoption";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Textarea } from "@/components/ui/form-controls";

export function ListingModeration({ id, status, name }: { id: number; status: string; name: string }) {
  const [reason, setReason] = useState("");
  if (status === "published") {
    return (
      <ConfirmDialog
        trigger={<Button size="xs" variant="secondary">Pause</Button>}
        title={`Pause the listing for ${name}?`}
        description="It's hidden from the adoption page until the shelter or the PawMap PH team publishes it again."
        confirmLabel="Pause listing"
        onConfirm={() => adminSetListingStatus(id, "paused", reason)}
      >
        <Field label="Reason for the shelter" htmlFor={`r-${id}`}>
          <Textarea id={`r-${id}`} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Please add the animal's vaccination details before relisting." />
        </Field>
      </ConfirmDialog>
    );
  }
  if (status === "paused") {
    return (
      <ConfirmDialog
        trigger={<Button size="xs" variant="secondary">Publish</Button>}
        title={`Publish the listing for ${name} again?`}
        confirmLabel="Publish"
        onConfirm={() => adminSetListingStatus(id, "published", "")}
      />
    );
  }
  return null;
}
