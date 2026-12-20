"use client";

import { Pencil, Plus, Send, Trash } from "lucide-react";
import { useState, useTransition } from "react";
import { deleteAnnouncement, saveAnnouncement, sendTestNotification, toggleNotificationEvent, updateNotificationEvent } from "@/actions/notifications";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { Switch } from "@/components/ui/switch";
import { ANNOUNCEMENT_AUDIENCE_LABELS, ANNOUNCEMENT_LEVEL_LABELS } from "@pawmap/shared/constants";
import { formatNumber } from "@pawmap/shared/format";
import { toastResult } from "@/utils/toast";

export type AnnouncementValues = { id: number; title: string; body: string; audience: string; level: string; starts_at: Date; ends_at: Date | null; is_published: boolean };

/** yyyy-MM-ddTHH:mm in Manila time for datetime-local inputs. */
function localValue(d: Date | null | undefined) {
  if (!d) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function AnnouncementDialog({ announcement: a }: { announcement?: AnnouncementValues }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(saveAnnouncement, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        {a ? <Button variant="ghost" size="icon-sm" aria-label={`Edit ${a.title}`}><Pencil /></Button> : <Button size="sm"><Plus /> New announcement</Button>}
      </DialogTrigger>
      <DialogContent title={a ? "Edit announcement" : "New announcement"} size="lg">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {a && <input type="hidden" name="id" value={a.id} />}
          <Field label="Title" htmlFor="title" error={errors.title}><Input {...field("title")} defaultValue={a?.title} maxLength={120} /></Field>
          <Field label="Message" htmlFor="body" error={errors.body}><Textarea {...field("body")} rows={3} defaultValue={a?.body} maxLength={600} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Who sees it" htmlFor="audience">
              <Select {...field("audience")} defaultValue={a?.audience ?? "everyone"}>
                {Object.entries(ANNOUNCEMENT_AUDIENCE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Level" htmlFor="level" hint="Critical banners can't be dismissed.">
              <Select {...field("level")} defaultValue={a?.level ?? "info"}>
                {Object.entries(ANNOUNCEMENT_LEVEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Starts" htmlFor="startsAt" optional hint="Philippine time. Empty means now." error={errors.startsAt}>
              <Input {...field("startsAt")} type="datetime-local" defaultValue={localValue(a?.starts_at)} />
            </Field>
            <Field label="Ends" htmlFor="endsAt" optional error={errors.endsAt}>
              <Input {...field("endsAt")} type="datetime-local" defaultValue={localValue(a?.ends_at)} />
            </Field>
          </div>
          <Checkbox name="isPublished" defaultChecked={a?.is_published ?? true} label="Published" />
          <Checkbox name="notifyUsers" label="Also send it as a notification" description="Appears in the bell menu of everyone in the audience." />
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteAnnouncement({ id, title }: { id: number; title: string }) {
  return (
    <ConfirmDialog
      trigger={<Button variant="ghost" size="icon-sm" aria-label={`Delete ${title}`}><Trash /></Button>}
      title="Delete this announcement?"
      description={title}
      confirmLabel="Delete"
      tone="danger"
      onConfirm={() => deleteAnnouncement(id)}
    />
  );
}

export type NotificationEvent = { key: string; name: string; description: string | null; audience: string; enabled: boolean; title_template: string; body_template: string; sent_30d: number };

/** What a notification is for, how it reads and how often it is sent. */
export function EventText({ event: e, editing }: { event: NotificationEvent; editing?: boolean }) {
  return (
    <>
      <p className="text-sm font-medium">{e.name} <span className="font-normal text-muted-foreground">· to {e.audience.toLowerCase()}</span></p>
      {e.description && <p className="text-xs text-muted-foreground">{e.description}</p>}
      {!editing && <p className="mt-1 text-xs text-subtle-foreground">“{e.title_template}” · {formatNumber(e.sent_30d)} sent in 30 days</p>}
    </>
  );
}

export function EventRow({ event: e }: { event: NotificationEvent }) {
  const [enabled, setEnabled] = useState(e.enabled);
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const { onSubmit, pending: saving, errors, field } = useActionForm(updateNotificationEvent, { onSuccess: () => setEditing(false) });
  return (
    <li className="px-5 py-4">
      <div className="grid grid-cols-[auto_1fr] items-start gap-x-4 sm:grid-cols-[auto_1fr_auto]">
        <Switch
          checked={enabled}
          disabled={pending}
          onCheckedChange={(v) => {
            setEnabled(v);
            start(async () => {
              const r = await toggleNotificationEvent(e.key, v);
              toastResult(r);
              if (!r.ok) setEnabled(!v);
            });
          }}
          aria-label={`Send "${e.name}"`}
          className="mt-0.5"
        />
        <div className="min-w-0"><EventText event={e} editing={editing} /></div>
        <div className="flex gap-1 max-sm:col-start-2 max-sm:-ml-2 max-sm:mt-1">
          <Button variant="ghost" size="icon-sm" onClick={() => start(async () => toastResult(await sendTestNotification(e.key)))} disabled={pending} aria-label={`Send a test of ${e.name} to yourself`} title="Send a test to yourself"><Send /></Button>
          <Button variant="ghost" size="icon-sm" onClick={() => setEditing((v) => !v)} aria-label={`Edit ${e.name}`} aria-expanded={editing}><Pencil /></Button>
        </div>
      </div>
      {editing && (
        <form onSubmit={onSubmit} className="mt-3 animate-fade-in space-y-3 sm:pl-15" noValidate>
          <input type="hidden" name="key" value={e.key} />
          <input type="hidden" name="enabled" value={enabled ? "on" : ""} />
          <Field label="Title" htmlFor={`t-${e.key}`} error={errors.titleTemplate}><Input {...field("titleTemplate")} id={`t-${e.key}`} defaultValue={e.title_template} /></Field>
          <Field label="Message" htmlFor={`b-${e.key}`}><Textarea {...field("bodyTemplate")} id={`b-${e.key}`} rows={2} defaultValue={e.body_template} /></Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="submit" size="sm" loading={saving}>Save</Button>
          </div>
        </form>
      )}
    </li>
  );
}
