"use client";

import { DatabaseBackup, Download, FlaskConical, Trash } from "lucide-react";
import { useTransition } from "react";
import { createBackup, deleteBackup, saveBackupSettings, verifyBackupNow } from "@/actions/settings";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Checkbox, Field, Input } from "@/components/ui/form-controls";
import { Tooltip } from "@/components/ui/menu";
import { toastResult } from "@/utils/toast";

export function CreateBackupButton({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" loading={pending} disabled={disabled} onClick={() => start(async () => toastResult(await createBackup()))}>
      <DatabaseBackup /> Back up now
    </Button>
  );
}

export function BackupActions({ id, name, canDownload, canVerify }: { id: number; name: string; canDownload: boolean; canVerify: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex justify-end gap-1">
      {canDownload && (
        <Tooltip content="Test restore">
          <Button variant="ghost" size="icon-sm" aria-label={`Test restoring ${name}`} disabled={!canVerify || pending} onClick={() => start(async () => toastResult(await verifyBackupNow(id)))}>
            <FlaskConical />
          </Button>
        </Tooltip>
      )}
      {canDownload && (
        <Tooltip content="Download">
          <a href={`/api/backups/${id}`} aria-label={`Download ${name}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground [&_svg]:size-4">
            <Download />
          </a>
        </Tooltip>
      )}
      <ConfirmDialog
        trigger={<Button variant="ghost" size="icon-sm" aria-label={`Delete ${name}`}><Trash /></Button>}
        title="Delete this backup?"
        description={`${name} will be removed from the server. This can't be undone.`}
        confirmLabel="Delete backup"
        tone="danger"
        onConfirm={() => deleteBackup(id)}
      />
    </div>
  );
}

export function BackupSettingsForm({ daily, keep }: { daily: boolean; keep: number }) {
  const { onSubmit, pending, errors, field } = useActionForm(saveBackupSettings);
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Checkbox name="daily" defaultChecked={daily} label="Back up every day" description="The worker writes one backup a day." />
      <Field label="Backups to keep" htmlFor="keep" hint="Older backups are deleted automatically." error={errors.keep}>
        <Input {...field("keep")} type="number" min={1} max={365} defaultValue={keep} className="w-28" />
      </Field>
      <Button type="submit" size="sm" variant="secondary" loading={pending}>Save schedule</Button>
    </form>
  );
}
