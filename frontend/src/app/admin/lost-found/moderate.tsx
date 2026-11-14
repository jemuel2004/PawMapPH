"use client";

import { useState } from "react";
import { moderateLostFound } from "@/actions/lostfound";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/form-controls";

const COPY = {
  approve: { label: "Approve", title: "Publish this post?", confirm: "Approve and publish", needsReason: false },
  reject: { label: "Reject", title: "Reject this post?", confirm: "Reject", needsReason: true },
  close: { label: "Close", title: "Close this post?", confirm: "Close post", needsReason: true },
} as const;

function Moderate({ id, decision, refCode }: { id: number; decision: keyof typeof COPY; refCode: string }) {
  const [open, setOpen] = useState(false);
  const copy = COPY[decision];
  const { onSubmit, pending, errors, field } = useActionForm(moderateLostFound, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button size="xs" variant={decision === "approve" ? "primary" : "secondary"}>{copy.label}</Button>
      </DialogTrigger>
      <DialogContent title={copy.title} description={`${refCode}. The person who posted is notified.`} size="sm">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="reportId" value={id} />
          <input type="hidden" name="decision" value={decision} />
          <Field label={copy.needsReason ? "Reason" : "Note"} optional={!copy.needsReason} htmlFor={`reason-${id}-${decision}`} error={errors.reason}>
            <Textarea {...field("reason")} id={`reason-${id}-${decision}`} rows={3} placeholder={decision === "reject" ? "e.g. Please repost with a clear photo of the pet." : decision === "close" ? "e.g. The owner confirmed the pet is home." : ""} />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" variant={decision === "reject" ? "danger" : "primary"} loading={pending}>{copy.confirm}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ModerateButtons({ id, status, refCode }: { id: number; status: string; refCode: string }) {
  return (
    <span className="inline-flex gap-1.5">
      {status === "pending" && <Moderate id={id} decision="approve" refCode={refCode} />}
      {status === "pending" && <Moderate id={id} decision="reject" refCode={refCode} />}
      {status === "active" && <Moderate id={id} decision="close" refCode={refCode} />}
    </span>
  );
}
