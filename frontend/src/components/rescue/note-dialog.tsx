"use client";

import { MessageSquarePlus } from "lucide-react";
import { useState } from "react";
import { addRescueNote } from "@/actions/rescues";
import { PhotoUploader } from "@/components/forms/photo-uploader";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Field, Textarea } from "@/components/ui/form-controls";

/** Adds a timeline note (and photos) to a rescue case. Staff can keep notes internal. */
export function NoteDialog({ reportId, staff, triggerLabel = "Add information" }: { reportId: number; staff?: boolean; triggerLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(addRescueNote, {
    resetOnSuccess: true,
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm"><MessageSquarePlus /> {triggerLabel}</Button>
      </DialogTrigger>
      <DialogContent
        title={staff ? "Add a case note" : "Add information to your report"}
        description={staff ? "Notes appear on the case timeline." : "The team and the assigned rescuer will see this."}
      >
        <form id={`note-${reportId}`} onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="reportId" value={reportId} />
          <Field label="Note" htmlFor="body" required error={errors.body}>
            <Textarea {...field("body")} rows={4} maxLength={2000} autoFocus placeholder={staff ? "What did you do or find?" : "e.g. The dog moved to the other side of the street."} />
          </Field>
          <Field label="Photos" optional>
            <PhotoUploader entity="rescue_update" max={4} onBusyChange={setUploading} />
          </Field>
          {staff && <Checkbox name="internal" label="Internal note" description="Hidden from the person who reported." />}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending} disabled={uploading}>Add note</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
