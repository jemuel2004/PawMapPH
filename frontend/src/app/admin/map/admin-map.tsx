"use client";

import Link from "next/link";
import { BadgeCheck, Flag, Move } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { moveRecord, setRecordVerification } from "@/actions/records";
import { LazyExploreMap, LazyLocationPicker } from "@/components/map/lazy";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { toastResult } from "@/utils/toast";

function MoveDialog({ id, onDone }: { id: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button size="xs" variant="secondary"><Move /> Move pin</Button>
      </DialogTrigger>
      <DialogContent title={`Move record #${id}`} description="Drag the pin or search for the correct place. The region, province, city and barangay are recalculated." size="lg">
        <form
          id={`move-${id}`}
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const lat = Number(fd.get("latitude"));
            const lng = Number(fd.get("longitude"));
            if (!Number.isFinite(lat) || !Number.isFinite(lng) || !fd.get("latitude")) return;
            start(async () => {
              const r = await moveRecord(id, lat, lng);
              toastResult(r);
              if (r.ok) {
                setOpen(false);
                onDone();
              }
            });
          }}
          className="space-y-4"
        >
          <LoadedPicker id={id} />
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Save new location</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Loads the record's current coordinates before showing the picker. */
function LoadedPicker({ id }: { id: string }) {
  const [point, setPoint] = useState<{ lat: number; lng: number } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    fetch(`/api/records/${id}/position`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setPoint(d ? { lat: d.latitude, lng: d.longitude } : null))
      .catch(() => alive && setPoint(null));
    return () => {
      alive = false;
    };
  }, [id]);
  if (point === undefined) return <div className="h-72 animate-shimmer rounded-lg bg-surface-sunken" />;
  return <LazyLocationPicker defaultValue={point} />;
}

function RecordActions({ id, refresh }: { id: string; refresh: () => void }) {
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
    <div className="flex flex-wrap gap-2">
      <Link href={`/admin/records/${id}`} className={buttonClass("secondary", "xs")}>Open record</Link>
      <Button size="xs" variant="secondary" disabled={pending} onClick={() => verify("verified")}><BadgeCheck /> Verify</Button>
      <Button size="xs" variant="secondary" disabled={pending} onClick={() => verify("flagged")}><Flag /> Flag</Button>
      <MoveDialog id={id} onDone={refresh} />
    </div>
  );
}

export function AdminMap({ categories }: { categories: { id: number; name: string }[] }) {
  return (
    <LazyExploreMap
      categories={categories}
      precise
      renderObservationActions={(id, refresh) => <RecordActions id={id} refresh={refresh} />}
    />
  );
}
