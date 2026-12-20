"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@pawmap/shared/action";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { toast } from "@/utils/toast";

const boxes = (formId: string) => Array.from(document.querySelectorAll<HTMLInputElement>(`input[form="${formId}"][name="ids[]"]`));

/** Ticks rows from code; the bar and the header checkbox hear of it as they do of a click. */
function tick(formId: string, checked: boolean) {
  boxes(formId).forEach((b) => (b.checked = checked));
  document.dispatchEvent(new Event("change"));
}

/** Runs `sync` when a row is ticked, and after every render: another page of results brings new rows. */
function useTicks(sync: () => void) {
  const run = useEffectEvent(sync);
  useEffect(() => run());
  useEffect(() => {
    const listen = () => run();
    document.addEventListener("change", listen);
    return () => document.removeEventListener("change", listen);
  }, []);
}

/** Header checkbox: selects every row checkbox on the page. */
export function BulkSelectAll({ formId }: { formId: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useTicks(() => {
    const all = boxes(formId);
    const checked = all.filter((b) => b.checked).length;
    if (!ref.current) return;
    ref.current.checked = all.length > 0 && checked === all.length;
    ref.current.indeterminate = checked > 0 && checked < all.length;
  });
  return (
    <label className="-m-2 flex items-center gap-2 p-2">
      <input
        ref={ref}
        type="checkbox"
        aria-label="Select all on this page"
        className="size-[18px] accent-[var(--primary)]"
        onChange={(e) => tick(formId, e.target.checked)}
      />
      <span className="hidden as-cards:inline">Select all</span>
    </label>
  );
}

export function RowCheckbox({ formId, value, label }: { formId: string; value: string; label: string }) {
  return (
    // The label's padding makes it easier to hit with a finger.
    <label className="-m-2 flex p-2">
      <input type="checkbox" name="ids[]" value={value} form={formId} aria-label={label} className="size-[18px] accent-[var(--primary)]" />
    </label>
  );
}

/** Appears when rows are selected; applies one action to all of them. */
export function BulkBar({
  formId,
  options,
  action,
  noun = "item",
}: {
  formId: string;
  options: { value: string; label: string }[];
  action: (fd: FormData) => Promise<ActionResult>;
  noun?: string;
}) {
  const [count, setCount] = useState(0);
  const [choice, setChoice] = useState(options[0]?.value ?? "");
  const [pending, start] = useTransition();
  useTicks(() => setCount(boxes(formId).filter((b) => b.checked).length));

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          try {
            const result = await action(fd);
            if (result.ok) {
              toast.success(result.message ?? "Done.");
              tick(formId, false);
            } else toast.error(result.message);
          } catch {
            toast.error("We couldn't reach the server. Nothing was changed.");
          }
        });
      }}
      hidden={count === 0}
      className="sticky bottom-4 z-20 mx-auto mt-3 flex w-fit max-w-full animate-fade-up flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-surface px-4 py-2.5 shadow-lg"
    >
      <span role="status" className="text-sm max-sm:basis-full"><span className="font-semibold">{count}</span> {noun}{count === 1 ? "" : "s"} selected</span>
      <Select name="status" value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Action" className="flex-1 sm:w-60 sm:flex-none">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
      <Button type="submit" size="sm" loading={pending}>Apply</Button>
    </form>
  );
}
