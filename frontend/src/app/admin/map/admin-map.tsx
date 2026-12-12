"use client";

import Link from "next/link";
import { BadgeCheck, Flag, Move } from "lucide-react";
import { useState, useTransition } from "react";
import { moveRecord, setRecordVerification } from "@/actions/records";
import { LazyExploreMap, LazyLocationPicker } from "@/components/map/lazy";
import { RecordVerificationBadge } from "@/components/shared/status";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useFetched } from "@/hooks/use-fetched";
import { toastResult } from "@/utils/toast";

/** What this person's role lets them do with a record. */
type Abilities = { canVerify: boolean; canMove: boolean };
type Point = { lat: number; lng: number };

function MoveDialog({ id, onDone }: { id: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const save = ({ lat, lng }: Point) =>
    start(async () => {
      const r = await moveRecord(id, lat, lng);
      toastResult(r);
      if (r.ok) {
        setOpen(false);
        onDone();
      }
    });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button size="xs" variant="secondary"><Move /> Move pin</Button>
      </DialogTrigger>
      <DialogContent title={`Move record #${id}`} description="Drag the pin or search for the correct place. The region, province, city and barangay are recalculated." size="lg">
        <MoveForm id={id} pending={pending} onSave={save} onCancel={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** The picker at the record's current position, or why this person can't move it. */
function MoveForm({ id, pending, onSave, onCancel }: { id: string; pending: boolean; onSave: (p: Point) => void; onCancel: () => void }) {
  const { data: position, problem } = useFetched<{ latitude: number; longitude: number }>(`/api/records/${id}/position`);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const [lat, lng] = [Number(fd.get("latitude")), Number(fd.get("longitude"))];
        if (fd.get("latitude") && Number.isFinite(lat) && Number.isFinite(lng)) onSave({ lat, lng });
      }}
      className="space-y-4"
    >
      {problem ? (
        <p role="alert" className="rounded-lg bg-surface-muted px-4 py-3 text-sm">{problem}</p>
      ) : position ? (
        <LazyLocationPicker defaultValue={{ lat: position.latitude, lng: position.longitude }} />
      ) : (
        <div className="h-72 animate-shimmer rounded-lg bg-surface-sunken" role="status" aria-label="Loading the record's position" />
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="secondary" onClick={onCancel} disabled={pending}>Cancel</Button>
        <Button type="submit" loading={pending} disabled={!position}>Save new location</Button>
      </div>
    </form>
  );
}

function CardActions({ id, status, refresh, canVerify, canMove }: { id: string; status: string; refresh: () => void } & Abilities) {
  const [pending, start] = useTransition();
  const verify = (status: "verified" | "flagged") =>
    start(async () => {
      const fd = new FormData();
      fd.set("ids", id);
      fd.set("status", status);
      const r = await setRecordVerification(fd);
      toastResult(r);
      if (r.ok) refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RecordVerificationBadge value={status} />
      <Link href={`/admin/records/${id}`} className={buttonClass("secondary", "xs")}>Open record</Link>
      {canVerify && status !== "verified" && <Button size="xs" variant="secondary" disabled={pending} onClick={() => verify("verified")}><BadgeCheck /> Verify</Button>}
      {canVerify && status !== "flagged" && <Button size="xs" variant="secondary" disabled={pending} onClick={() => verify("flagged")}><Flag /> Flag</Button>}
      {canMove && <MoveDialog id={id} onDone={refresh} />}
    </div>
  );
}

export function AdminMap({ categories, may, ...abilities }: { categories: { id: number; name: string }[]; may: { report: boolean; correct: boolean } } & Abilities) {
  return (
    <LazyExploreMap
      categories={categories}
      precise
      may={may}
      renderObservationActions={(record, refresh) => <CardActions id={record.id} status={record.verification_status} refresh={refresh} {...abilities} />}
    />
  );
}
