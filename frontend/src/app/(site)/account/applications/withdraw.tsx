"use client";

import { withdrawApplication } from "@/actions/adoption";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function WithdrawButton({ id, name }: { id: number; name: string }) {
  return (
    <ConfirmDialog
      trigger={<Button variant="secondary" size="sm" className="shrink-0">Withdraw</Button>}
      title={`Withdraw your application for ${name}?`}
      description="The shelter will be notified. You can apply again later if the listing is still open."
      confirmLabel="Withdraw application"
      tone="danger"
      onConfirm={() => withdrawApplication(id)}
    />
  );
}
