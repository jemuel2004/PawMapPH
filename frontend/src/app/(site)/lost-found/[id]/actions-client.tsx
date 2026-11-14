"use client";

import { Archive, PartyPopper, Send } from "lucide-react";
import { useState } from "react";
import { closeLostFoundReport, sendLostFoundContact } from "@/actions/lostfound";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Textarea } from "@/components/ui/form-controls";

export function OwnerActions({ id, kind }: { id: number; kind: "lost" | "found" }) {
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmDialog
        trigger={<Button size="sm"><PartyPopper /> {kind === "lost" ? "We're reunited" : "Returned to owner"}</Button>}
        title="Mark as reunited?"
        description="The post closes and disappears from the map. Thank you for updating it!"
        confirmLabel="Mark as reunited"
        onConfirm={() => closeLostFoundReport(id, "reunited")}
      />
      <ConfirmDialog
        trigger={<Button variant="secondary" size="sm"><Archive /> Close post</Button>}
        title="Close this post?"
        description="Use this if the post is no longer needed for another reason."
        confirmLabel="Close post"
        onConfirm={() => closeLostFoundReport(id, "closed")}
      />
    </div>
  );
}

export function ContactForm({ id, defaultContact, kind }: { id: number; defaultContact: string; kind: "lost" | "found" }) {
  const [sent, setSent] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(sendLostFoundContact, { onSuccess: () => setSent(true) });
  if (sent) {
    return <p className="rounded-md bg-success-soft px-3 py-2 text-sm text-success-foreground">Message sent. They&apos;ll contact you using the details you shared.</p>;
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <input type="hidden" name="reportId" value={id} />
      <Field label="Message" htmlFor="message" error={errors.message}>
        <Textarea {...field("message")} rows={3} maxLength={1000} placeholder={kind === "lost" ? "e.g. I think I saw this dog near the market this morning." : "e.g. This looks like my dog Choco. She has a notch on her left ear."} />
      </Field>
      <Field label="How they can reach you" htmlFor="contactInfo" error={errors.contactInfo}>
        <Input {...field("contactInfo")} defaultValue={defaultContact} />
      </Field>
      <Button type="submit" className="w-full" loading={pending}>{!pending && <Send />} Send message</Button>
    </form>
  );
}
