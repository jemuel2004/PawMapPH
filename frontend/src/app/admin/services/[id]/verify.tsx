"use client";

import { useState, useTransition } from "react";
import { setServiceVerification } from "@/actions/directory";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Textarea } from "@/components/ui/form-controls";
import { toastResult } from "@/utils/toast";

export function ServiceVerify({ id, status }: { id: number; status: string }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const send = (s: string, n?: string) => {
    const fd = new FormData();
    fd.set("ids", String(id));
    fd.set("status", s);
    if (n) fd.set("note", n);
    return setServiceVerification(fd);
  };
  return (
    <div className="flex gap-2">
      {status !== "verified" && (
        <Button size="sm" loading={pending} onClick={() => start(async () => toastResult(await send("verified")))}>Verify</Button>
      )}
      {status !== "rejected" && (
        <ConfirmDialog trigger={<Button size="sm" variant="secondary">Reject</Button>} title="Reject this listing?" description="Rejected listings are hidden from the public locator." confirmLabel="Reject" tone="danger" onConfirm={() => send("rejected", note)}>
          <Field label="Reason" htmlFor={`n-${id}`}>
            <Textarea id={`n-${id}`} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Permanently closed according to two reports." />
          </Field>
        </ConfirmDialog>
      )}
    </div>
  );
}
