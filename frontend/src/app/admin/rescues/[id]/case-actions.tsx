"use client";

import { CircleCheck, CircleX, GitMerge, RefreshCw, UserCheck } from "lucide-react";
import { useState } from "react";
import { adminSetRescueStatus, assignRescuer, markRescueDuplicate, reviewRescueReport } from "@/actions/rescues";
import { useActionForm } from "@/hooks/use-action-form";
import { RESCUER_AVAILABILITY_LABELS, URGENCY_LABELS } from "@pawmap/shared/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form-controls";
import { cn, labelOf } from "@/utils";

export function ReviewPanel({ reportId, urgency }: { reportId: number; urgency: string }) {
  const [decision, setDecision] = useState<"approve" | "reject">("approve");
  const { onSubmit, pending, errors, field } = useActionForm(reviewRescueReport);
  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <input type="hidden" name="reportId" value={reportId} />
      <input type="hidden" name="decision" value={decision} />
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Decision">
        {(["approve", "reject"] as const).map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={decision === d}
            onClick={() => setDecision(d)}
            className={cn(
              "flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors",
              decision === d
                ? d === "approve" ? "border-success bg-success-soft text-success-foreground" : "border-danger bg-danger-soft text-danger-foreground"
                : "border-border-strong hover:bg-surface-muted",
            )}
          >
            {d === "approve" ? <CircleCheck className="size-4" /> : <CircleX className="size-4" />}
            {d === "approve" ? "Approve" : "Reject"}
          </button>
        ))}
      </div>
      {decision === "approve" && (
        <Field label="Urgency" htmlFor="urgency" hint="Correct it if the report over- or under-states the situation.">
          <Select {...field("urgency")} defaultValue={urgency}>
            {Object.entries(URGENCY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
      )}
      <Field label={decision === "reject" ? "Reason (sent to the reporter)" : "Note"} htmlFor="note" optional={decision === "approve"} error={errors.note}>
        <Textarea {...field("note")} rows={3} placeholder={decision === "reject" ? "e.g. We couldn't confirm the location. Please resubmit with a landmark." : "e.g. Called the reporter; dog still at the location."} />
      </Field>
      <Button type="submit" className="w-full" variant={decision === "reject" ? "danger" : "primary"} loading={pending}>
        {decision === "approve" ? "Approve report" : "Reject report"}
      </Button>
    </form>
  );
}

type Rescuer = { id: string; full_name: string; organization: string | null; availability: string; distance_km: number | null; within_coverage: boolean; active_cases: number; coverage_radius_km: number };

export function AssignDialog({ reportId, rescuers, currentId }: { reportId: number; rescuers: Rescuer[]; currentId: string | null }) {
  const [open, setOpen] = useState(false);
  const best = rescuers.find((r) => r.availability === "available" && r.within_coverage && r.id !== currentId);
  const [selected, setSelected] = useState(best?.id ?? "");
  const { onSubmit, pending, errors, field } = useActionForm(assignRescuer, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button size="sm"><UserCheck /> {currentId ? "Reassign" : "Assign rescuer"}</Button>
      </DialogTrigger>
      <DialogContent title={currentId ? "Reassign this case" : "Assign a rescuer"} description="Rescuers are sorted by distance from the report. Coverage and workload are shown for each." size="lg">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="reportId" value={reportId} />
          <input type="hidden" name="rescuerId" value={selected} />
          <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-md border border-border" role="radiogroup" aria-label="Rescuers" data-field="rescuerId">
            {rescuers.map((r) => (
              <li key={r.id}>
                <label className={cn("flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-surface-muted", selected === r.id && "bg-primary-soft")}>
                  <input type="radio" name="pick" checked={selected === r.id} onChange={() => setSelected(r.id)} className="size-4 shrink-0 accent-[var(--primary)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{r.full_name}{r.id === currentId && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(current)</span>}</span>
                    <span className="block truncate text-xs text-muted-foreground">{r.organization ?? "Independent"} · covers {r.coverage_radius_km} km · {r.active_cases} active {r.active_cases === 1 ? "case" : "cases"}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="tabular text-sm">{r.distance_km !== null ? `${r.distance_km} km` : "—"}</span>
                    <span className="flex gap-1">
                      {!r.within_coverage && <Badge tone="warning">Outside area</Badge>}
                      <Badge tone={r.availability === "available" ? "success" : r.availability === "busy" ? "warning" : "neutral"}>{labelOf(RESCUER_AVAILABILITY_LABELS, r.availability)}</Badge>
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {errors.rescuerId && <p className="text-xs text-danger-foreground">{errors.rescuerId}</p>}
          <Field label="Message to the rescuer" htmlFor="note" optional>
            <Textarea {...field("note")} rows={2} placeholder="e.g. Reporter says the dog is aggressive; bring a catch pole." />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending} disabled={!selected}>Assign</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StatusDialog({ reportId, current }: { reportId: number; current: string }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(adminSetRescueStatus, { onSuccess: () => setOpen(false) });
  const closed = ["resolved", "unable_to_locate", "rejected", "cancelled"].includes(current);
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm"><RefreshCw /> {closed ? "Reopen" : "Change status"}</Button>
      </DialogTrigger>
      <DialogContent title={closed ? "Reopen this case" : "Change case status"} description="The reporter is notified with your reason." size="sm">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="reportId" value={reportId} />
          <Field label="New status" htmlFor="status" error={errors.status}>
            <Select {...field("status")} defaultValue={closed ? "approved" : "cancelled"}>
              <option value="approved">Reopen, waiting for a rescuer</option>
              {!closed && <option value="cancelled">Cancelled</option>}
              {!closed && <option value="unable_to_locate">Unable to locate</option>}
              {!closed && <option value="resolved">Resolved</option>}
            </Select>
          </Field>
          <Field label="Reason" htmlFor="note" error={errors.note}>
            <Textarea {...field("note")} rows={3} />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Update status</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MergeButton({ reportId, originalId, originalRef }: { reportId: number; originalId: number; originalRef: string }) {
  return (
    <ConfirmDialog
      trigger={<Button variant="secondary" size="xs"><GitMerge /> Merge into {originalRef}</Button>}
      title={`Merge into ${originalRef}?`}
      description="This report is closed as a duplicate and the reporter is told the other case covers the same animal."
      confirmLabel="Merge"
      onConfirm={() => markRescueDuplicate(reportId, originalId)}
    />
  );
}
