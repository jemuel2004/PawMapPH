"use client";

import { Reply } from "lucide-react";
import { useState } from "react";
import { respondToFeedback } from "@/actions/feedback";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form-controls";
import { FEEDBACK_STATUS_LABELS } from "@pawmap/shared/constants";

export function RespondDialog({ id, refCode, status, response }: { id: number; refCode: string; status: string; response: string | null }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(respondToFeedback, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button size="xs" variant="secondary"><Reply /> {response ? "Update" : "Respond"}</Button>
      </DialogTrigger>
      <DialogContent title={`Respond to ${refCode}`} description="Resolving or dismissing sends your reply to the person who reported it." size="sm">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="id" value={id} />
          <Field label="Status" htmlFor={`status-${id}`}>
            <Select {...field("status")} id={`status-${id}`} defaultValue={status === "open" ? "resolved" : status}>
              {Object.entries(FEEDBACK_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Reply" htmlFor={`response-${id}`} error={errors.response}>
            <Textarea {...field("response")} id={`response-${id}`} rows={4} defaultValue={response ?? ""} placeholder="e.g. Thanks! We updated the clinic's phone number." />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
