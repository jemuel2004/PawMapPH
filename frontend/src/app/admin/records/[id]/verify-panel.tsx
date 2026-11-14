"use client";

import { Trash } from "lucide-react";
import { useState, useTransition } from "react";
import { deleteRecord, setRecordVerification } from "@/actions/records";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Textarea } from "@/components/ui/form-controls";
import { RECORD_VERIFICATION_LABELS } from "@pawmap/shared/constants";
import { toastResult } from "@/utils/toast";
import { useRouter } from "next/navigation";
import { cn } from "@/utils";

export function VerifyPanel({ id, current, note }: { id: string; current: string; note: string | null }) {
  const [text, setText] = useState(note ?? "");
  const [pending, start] = useTransition();
  const set = (status: string) =>
    start(async () => {
      const fd = new FormData();
      fd.set("ids", id);
      fd.set("status", status);
      if (text) fd.set("note", text);
      toastResult(await setRecordVerification(fd));
    });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {(["verified", "flagged", "unverified", "rejected"] as const).map((s) => (
          <Button
            key={s}
            variant={current === s ? "primary" : "secondary"}
            size="sm"
            disabled={pending || current === s}
            onClick={() => set(s)}
            className={cn(current === s && "disabled:opacity-100")}
          >
            {RECORD_VERIFICATION_LABELS[s]}
          </Button>
        ))}
      </div>
      <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Note (e.g. photo confirms the identification)" aria-label="Verification note" />
    </div>
  );
}

export function DeleteRecordButton({ id }: { id: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={<Button variant="danger-ghost" size="sm"><Trash /> Delete record</Button>}
      title={`Delete record #${id}?`}
      description="This permanently removes the record. To hide a doubtful record but keep it for reference, reject it instead."
      confirmLabel="Delete permanently"
      tone="danger"
      onConfirm={async () => {
        const r = await deleteRecord(id);
        if (r.ok && r.redirect) router.push(r.redirect);
        return r;
      }}
    />
  );
}
