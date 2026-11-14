"use client";

import { useList } from "@/components/data/list-controls";
import { Input } from "@/components/ui/form-controls";

/** From/to date inputs bound to the `from` and `to` URL params. */
export function DateRange() {
  const { params, setParams } = useList();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  return (
    <div className="flex items-center gap-2">
      <Input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => setParams({ from: e.target.value || null })} className="w-full sm:w-38" />
      <span className="text-sm text-muted-foreground">to</span>
      <Input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => setParams({ to: e.target.value || null })} className="w-full sm:w-38" />
    </div>
  );
}
