"use client";

import { useState } from "react";
import { submitFeedback } from "@/actions/feedback";
import { PhotoUploader } from "@/components/forms/photo-uploader";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { FEEDBACK_ISSUE_LABELS, FEEDBACK_TARGET_LABELS } from "@pawmap/shared/constants";

export function FeedbackForm({ targetType, targetId, targetLabel }: { targetType: string; targetId: string; targetLabel: string }) {
  const [type, setType] = useState(targetType);
  const [uploading, setUploading] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(submitFeedback);
  const linked = Boolean(targetId && targetLabel);
  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
      {linked ? (
        <div className="rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          <p className="text-muted-foreground">{FEEDBACK_TARGET_LABELS[targetType as keyof typeof FEEDBACK_TARGET_LABELS]}</p>
          <p className="font-medium">{targetLabel}</p>
          <input type="hidden" name="targetType" value={targetType} />
          <input type="hidden" name="targetId" value={targetId} />
          <input type="hidden" name="targetLabel" value={targetLabel} />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What is it about?" htmlFor="targetType" required error={errors.targetType}>
            <Select {...field("targetType")} value={type} onChange={(e) => setType(e.target.value)}>
              {Object.entries(FEEDBACK_TARGET_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          {type !== "general" && (
            <Field label="Name of the place or animal" htmlFor="targetLabel" optional error={errors.targetLabel}>
              <Input {...field("targetLabel")} placeholder="e.g. Happy Paws Animal Clinic" />
            </Field>
          )}
        </div>
      )}
      <Field label="What's wrong?" htmlFor="issueType" required error={errors.issueType}>
        <Select {...field("issueType")} defaultValue="">
          <option value="" disabled>Choose one</option>
          {Object.entries(FEEDBACK_ISSUE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </Field>
      <Field label="Details" htmlFor="message" required error={errors.message}>
        <Textarea {...field("message")} rows={4} maxLength={2000} placeholder="e.g. The clinic moved to a new address last month." />
      </Field>
      <Field label="Suggested correction" htmlFor="suggestion" optional error={errors.suggestion}>
        <Textarea {...field("suggestion")} rows={3} maxLength={1000} placeholder="e.g. New address: 45 Rizal Ave., Brgy. San Roque" />
      </Field>
      <Field label="Photo" optional hint="A photo of a sign, storefront or the animal can help.">
        <PhotoUploader entity="feedback" max={2} onBusyChange={setUploading} />
      </Field>
      <div className="flex justify-end border-t border-border pt-5">
        <Button type="submit" loading={pending} disabled={uploading}>Send report</Button>
      </div>
    </form>
  );
}
