"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@pawmap/shared/action";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";

const boxes = (formId: string) => Array.from(document.querySelectorAll<HTMLInputElement>(`input[form="${formId}"][name="ids[]"]`));

/** Header checkbox: selects every row checkbox on the page. */
export function BulkSelectAll({ formId }: { formId: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const sync = () => {
      const all = boxes(formId);
      const checked = all.filter((b) => b.checked).length;
      if (!ref.current) return;
      ref.current.checked = all.length > 0 && checked === all.length;
      ref.current.indeterminate = checked > 0 && checked < all.length;
    };
    document.addEventListener("change", sync);
    sync();
    return () => document.removeEventListener("change", sync);
  }, [formId]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label="Select all on this page"
      className="size-[18px] accent-[var(--primary)]"
      onChange={(e) => {
        boxes(formId).forEach((b) => (b.checked = e.target.checked));
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}

export function RowCheckbox({ formId, value, label }: { formId: string; value: string; label: string }) {
  return <input type="checkbox" name="ids[]" value={value} form={formId} aria-label={label} className="size-[18px] accent-[var(--primary)]" />;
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
  useEffect(() => {
    const sync = () => setCount(boxes(formId).filter((b) => b.checked).length);
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
  }, [formId]);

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
              boxes(formId).forEach((b) => (b.checked = false));
              setCount(0);
            } else toast.error(result.message);
          } catch {
            toast.error("We couldn't reach the server. Nothing was changed.");
          }
        });
      }}
      className={cn(
        "sticky bottom-4 z-20 mx-auto mt-3 flex w-fit items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 shadow-lg transition-[translate,opacity,scale] duration-200 ease-out",
        count > 0 ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-4 scale-95 opacity-0",
      )}
      aria-hidden={count === 0}
    >
      <span className="text-sm"><span className="font-semibold">{count}</span> {noun}{count === 1 ? "" : "s"} selected</span>
      <Select name="status" value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Action" className="w-44">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
      <Button type="submit" size="sm" loading={pending}>Apply</Button>
    </form>
  );
}
